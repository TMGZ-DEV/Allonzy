// Accueil du groupe : solde, messages non lus, prochaine activité, galerie et mot du groupe.
// Vraies routes, API et temps réel simulés.
import type { Message } from '@allonzy/shared';
import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import { act, fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';
import * as SecureStore from 'expo-secure-store';
import path from 'node:path';

import { lignesTampon, motACote, motParDefaut } from './groupes/affichage';
import { type ApiSimulee, ID_MOI, simulerApi } from './test/apiSimulee';
import { ServeurTempsReelSimule } from './test/serveurTempsReelSimule';

const GROUPE = '00000000-0000-4000-8000-0000000000f1';
const SAM = '00000000-0000-4000-8000-00000000000a';

let mockServeur: ServeurTempsReelSimule;
jest.mock('socket.io-client', () => ({
  io: (...args: Parameters<ServeurTempsReelSimule['fabrique']>) => mockServeur.fabrique(...args),
}));

jest.mock('expo-secure-store', () => {
  const valeurs = new Map<string, string>();
  return {
    getItemAsync: (cle: string) => Promise.resolve(valeurs.get(cle) ?? null),
    setItemAsync: (cle: string, valeur: string) => {
      valeurs.set(cle, valeur);
      return Promise.resolve();
    },
    deleteItemAsync: (cle: string) => {
      valeurs.delete(cle);
      return Promise.resolve();
    },
  };
});

const routes = path.join(__dirname, 'app');
let api: ApiSimulee;

const deSam = (contenu: string): Message => ({
  id: '00000000-0000-4000-8000-0000000000c1',
  groupeId: GROUPE,
  contenu,
  creeLe: '2027-03-01T10:00:00.000Z',
  auteur: { utilisateurId: SAM, pseudo: 'sam' },
});

const activite = (id: string, date: string, heure: string, titre: string) => ({
  id,
  titre,
  date,
  heure,
  lieu: null,
  position: null,
  description: null,
  auteur: { utilisateurId: SAM, pseudo: 'sam' },
  creeLe: '2026-12-01T10:00:00.000Z',
  peutSupprimer: false,
  peutModifier: false,
});

beforeEach(async () => {
  jest.useFakeTimers({
    now: new Date(2027, 3, 13, 12),
    doNotFake: ['nextTick', 'setImmediate'],
  });
  api = simulerApi();
  global.fetch = api.fetch;
  await SecureStore.setItemAsync('allonzy.jetonRafraichissement', 'rafraichissement-0');
  api.jetonsValides.add('rafraichissement-0');
  api.groupes.push({
    id: GROUPE,
    nom: 'Lisbonne entre potes',
    paysCode: 'PT',
    ville: 'Lisbonne',
    dateDebut: '2027-04-12',
    dateFin: '2027-04-19',
    devise: 'EUR',
  });
  api.membres.set(GROUPE, [
    { utilisateurId: ID_MOI, pseudo: 'lea', role: 'ADMIN' },
    { utilisateurId: SAM, pseudo: 'sam', role: 'MEMBRE' },
  ]);
  mockServeur = new ServeurTempsReelSimule();
  mockServeur.accepter = (jeton) => api.accesValides.has(jeton);
  mockServeur.groupesAutorises.add(GROUPE);
});
afterEach(() => {
  jest.useRealTimers();
});

async function ouvrir() {
  await renderRouter(routes, { initialUrl: `/groupes/${GROUPE}` });
  await screen.findByRole('header', { name: 'Lisbonne entre potes' });
}

describe('Onglets du groupe', () => {
  it('gardent le groupe ouvert depuis « Mes groupes »', async () => {
    await renderRouter(routes, { initialUrl: '/' });
    await fireEvent.press(await screen.findByText('Lisbonne entre potes'));
    await screen.findByText('Prochaine activité');
    for (const [onglet, chemin] of [
      ['Dépenses', 'depenses'],
      ['Messages', 'messages'],
      ['Agenda', 'propositions'],
      ['Plus', 'membres'],
    ] as const) {
      await fireEvent.press(screen.getByRole('tab', { name: onglet }));
      await waitFor(() => {
        expect(api.appels()).toContain(`/groupes/${GROUPE}/${chemin}`);
      });
    }
    expect(api.appels().filter((appel) => appel.includes('undefined'))).toEqual([]);
  });
});

describe('Accueil du groupe', () => {
  it('résume un voyage encore vide', async () => {
    await ouvrir();
    expect(screen.getByText('Lisbonne, Portugal · 12 – 19 avr. 2027')).toBeTruthy();
    expect(await screen.findByLabelText('2 membres')).toBeTruthy();
    expect(await screen.findByText('Tes comptes sont à jour')).toBeTruthy();
    expect(await screen.findByText('Aucun message pour l’instant')).toBeTruthy();
    expect(await screen.findByText('Rien de prévu')).toBeTruthy();
    expect(await screen.findByText('Aucune photo')).toBeTruthy();
  });

  it.each([
    [4250, /^\+42,50\s€$/, 'On te doit de l’argent'],
    [-4250, /^[-−]42,50\s€$/, 'Tu dois de l’argent'],
  ])('dit le sens du solde (%d centimes) et ouvre les dépenses', async (solde, montant, sens) => {
    api.soldes.set(GROUPE, {
      devise: 'EUR',
      soldes: [
        { utilisateurId: ID_MOI, pseudo: 'lea', soldeCentimes: solde, parti: false },
        { utilisateurId: SAM, pseudo: 'sam', soldeCentimes: -solde, parti: false },
      ],
    });
    await ouvrir();
    expect(await screen.findByText(montant)).toBeTruthy();
    expect(screen.getByText(sens)).toBeTruthy();
    await fireEvent.press(screen.getByLabelText(/^Mon solde/));
    expect(screen).toHavePathname(`/groupes/${GROUPE}/depenses`);
  });

  it('montre la prochaine activité, pas celles déjà commencées', async () => {
    api.activites.set(GROUPE, [
      activite('a-1', '2027-04-13', '11:59', 'Musée'),
      activite('a-2', '2027-04-14', '10:00', 'Tram 28'),
    ]);
    await ouvrir();
    expect(await screen.findByText('Tram 28')).toBeTruthy();
    expect(screen.getByText('mer. 14 avr. · 10:00')).toBeTruthy();
    expect(screen.queryByText('Musée')).toBeNull();

    // La carte ouvre le calendrier, où l'activité se trouve, pas les propositions.
    await fireEvent.press(screen.getByLabelText(/^Prochaine activité : Tram 28/));
    expect(await screen.findByRole('tab', { name: 'Calendrier', selected: true })).toBeTruthy();
  });

  it('compte les non lus et les nouvelles photos, puis retombe à zéro après lecture', async () => {
    api.messages.set(GROUPE, [deSam('Qui prend la voiture ?')]);
    api.accueils.set(GROUPE, { mot: null, messagesNonLus: 3, photos: 12, nouvellesPhotos: 2 });
    await ouvrir();
    expect(await screen.findByLabelText('Messages, 3 non lus')).toBeTruthy();
    expect(screen.getByText('Qui prend la voiture ?')).toBeTruthy();
    expect(screen.getByText('et 2 autres messages')).toBeTruthy();
    expect(screen.getByLabelText('Galerie, 12 photos, 2 nouvelles')).toBeTruthy();

    await fireEvent.press(screen.getByLabelText('Messages, 3 non lus'));
    await waitFor(() => {
      expect(api.vusRecus).toEqual([[GROUPE, 'messages']]);
    });
    await fireEvent.press(screen.getByRole('tab', { name: 'Accueil' }));
    expect(await screen.findByLabelText('Messages, 0 non lu')).toBeTruthy();
    expect(screen.queryByText(/autres? messages?$/)).toBeNull();
  });

  it('dit une panne au lieu de montrer des cartes vides, puis réessaie', async () => {
    let enPanne = true;
    const normal = api.fetch;
    global.fetch = (entree, init) =>
      enPanne && (entree as string).endsWith('/soldes')
        ? Promise.resolve({
            status: 404,
            ok: false,
            json: () => Promise.resolve({ erreur: { code: 'X', message: 'Soldes en panne.' } }),
          } as Response)
        : normal(entree, init);
    await ouvrir();
    expect(await screen.findByText('Soldes en panne.')).toBeTruthy();

    enPanne = false;
    await fireEvent.press(screen.getByText('Réessayer'));
    expect(await screen.findByText('Tes comptes sont à jour')).toBeTruthy();
    expect(screen.queryByText('Soldes en panne.')).toBeNull();
  });

  it('la galerie ouverte depuis l’accueil y ramène', async () => {
    await ouvrir();
    await fireEvent.press(screen.getByLabelText(/^Galerie/));
    await fireEvent.press(await screen.findByRole('button', { name: 'Accueil' }));
    expect(screen).toHavePathname(`/groupes/${GROUPE}`);
  });

  it('relit les compteurs quand le serveur annonce un changement', async () => {
    await ouvrir();
    expect(await screen.findByLabelText('Messages, 0 non lu')).toBeTruthy();
    await waitFor(() => {
      expect(mockServeur.socket.salons()).toEqual([GROUPE]);
    });
    api.accueils.set(GROUPE, {
      mot: 'vamos !',
      messagesNonLus: 1,
      photos: 0,
      nouvellesPhotos: 0,
    });
    await act(() => {
      mockServeur.socket.recevoir('accueil:modifie', { groupeId: GROUPE });
    });
    expect(await screen.findByLabelText('Messages, 1 non lu')).toBeTruthy();
    expect(screen.getByText('vamos !')).toBeTruthy();
  });

  it('change le mot du groupe, puis revient au mot de départ quand il est vidé', async () => {
    await ouvrir();
    await fireEvent.press(await screen.findByText('on y est !!'));
    const champ = screen.getByLabelText('Mot affiché sur l’accueil');
    expect(champ.props.maxLength).toBe(20);
    await fireEvent.changeText(champ, ' vamos ! ');
    await fireEvent.press(screen.getByText('Enregistrer'));
    expect(await screen.findByLabelText('Mot du groupe : vamos !')).toBeTruthy();

    await fireEvent.press(screen.getByText('vamos !'));
    await fireEvent.changeText(screen.getByLabelText('Mot affiché sur l’accueil'), '');
    await fireEvent.press(screen.getByText('Enregistrer'));
    expect(await screen.findByLabelText('Mot du groupe : on y est !!')).toBeTruthy();
    expect(api.motsRecus).toEqual([
      [GROUPE, 'vamos !'],
      [GROUPE, ''],
    ]);
  });
});

describe('affichage d’un groupe', () => {
  it.each([
    [{ ville: 'Lisboa', paysCode: 'PT' }, 'LISBOA'],
    [{ ville: 'Lisbonne', paysCode: 'PT' }, 'LIS'],
    [{ ville: 'Les Arcs', paysCode: 'FR' }, 'ARCS'],
    [{ ville: null, paysCode: 'FR' }, 'FRANCE'],
  ])('tampon de %j : %s', (lieu, attendu) => {
    expect(lignesTampon({ ...lieu, dateDebut: '2027-04-12' })).toEqual([attendu, '04 · 27']);
  });

  it.each([
    ['2027-04-11', 'trop hâte !!'],
    ['2027-04-12', 'on y est !!'],
    ['2027-04-19', 'on y est !!'],
    ['2027-04-20', 'c’était bien !'],
  ])('mot de départ le %s : %s', (jour, mot) => {
    expect(motParDefaut({ dateDebut: '2027-04-12', dateFin: '2027-04-19' }, jour)).toBe(mot);
  });

  it('pose le mot à côté du titre seulement s’il y tient', () => {
    expect(motACote('Lisbonne entre potes', 'trop hâte !!', 350)).toBe(true);
    expect(motACote('Lisbonne entre potes', 'un mot de vingt lett', 280)).toBe(false);
    expect(motACote('Lisbonne entre potes', 'trop hâte !!', 0)).toBe(false);
  });
});
