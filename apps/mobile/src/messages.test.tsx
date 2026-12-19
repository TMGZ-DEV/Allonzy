// Messagerie du groupe (T03.1) : envoi, affichage de l'auteur et de l'heure, réception en direct ; vraies routes, API et temps réel simulés.
import type { Message } from '@allonzy/shared';
import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import * as SecureStore from 'expo-secure-store';
import { act, fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';
import path from 'node:path';

import { horodatageAffiche } from './dates';
import { type ApiSimulee, ID_MOI, simulerApi } from './test/apiSimulee';
import { ServeurTempsReelSimule } from './test/serveurTempsReelSimule';

const GROUPE = '00000000-0000-4000-8000-0000000000a1';
const HUGO = '00000000-0000-4000-8000-00000000000b';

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

// Serveur temps réel simulé à la place de Socket.IO (préfixe `mock` exigé par jest.mock).
let mockServeur: ServeurTempsReelSimule;
jest.mock('socket.io-client', () => ({
  io: (...args: Parameters<ServeurTempsReelSimule['fabrique']>) => mockServeur.fabrique(...args),
}));

const routes = path.join(__dirname, 'app');
let api: ApiSimulee;

beforeEach(async () => {
  api = simulerApi();
  global.fetch = api.fetch;
  await SecureStore.setItemAsync('allonzy.jetonRafraichissement', 'rafraichissement-0');
  api.jetonsValides.add('rafraichissement-0');
  api.membres.set(GROUPE, [
    { utilisateurId: ID_MOI, pseudo: 'lea', role: 'ADMIN' },
    { utilisateurId: HUGO, pseudo: 'hugo', role: 'MEMBRE' },
  ]);
  mockServeur = new ServeurTempsReelSimule();
  mockServeur.accepter = (jeton) => api.accesValides.has(jeton);
  mockServeur.groupesAutorises.add(GROUPE);
});

const deHugo = (contenu: string, creeLe = new Date().toISOString()): Message => ({
  id: '00000000-0000-4000-8000-0000000000c1',
  groupeId: GROUPE,
  contenu,
  creeLe,
  auteur: { utilisateurId: HUGO, pseudo: 'hugo' },
});

async function ouvrir() {
  await renderRouter(routes, { initialUrl: `/groupes/${GROUPE}/messages` });
}

async function ecrire(texte: string) {
  await fireEvent.changeText(await screen.findByLabelText('Écrire un message'), texte);
}

describe('messagerie du groupe', () => {
  it('invite à lancer la conversation quand il n’y a aucun message', async () => {
    await ouvrir();
    expect(await screen.findByText('Aucun message')).toBeTruthy();
    expect(screen.getByText('Lance la conversation !')).toBeTruthy();
  });

  it('affiche l’auteur et l’heure des messages des autres', async () => {
    const creeLe = '2027-04-13T16:02:00.000Z';
    api.messages.set(GROUPE, [deHugo('L’appart est réservé !', creeLe)]);
    await ouvrir();
    expect(await screen.findByText('L’appart est réservé !')).toBeTruthy();
    expect(screen.getByText(`hugo · ${horodatageAffiche(creeLe)}`)).toBeTruthy();
  });

  it('envoie un message, puis l’affiche avec son heure', async () => {
    await ouvrir();
    await screen.findByText('Aucun message');
    await ecrire('  On réserve le tram 28 ?  ');
    await fireEvent.press(screen.getByText('Envoyer'));

    expect(await screen.findByText('On réserve le tram 28 ?')).toBeTruthy();
    expect(api.messagesRecus).toEqual([[GROUPE, 'On réserve le tram 28 ?']]);
    const envoye = api.messages.get(GROUPE)?.[0];
    expect(
      await screen.findByText(`${horodatageAffiche(envoye?.creeLe ?? '')} · Envoyé`),
    ).toBeTruthy();
    expect(screen.getByLabelText('Écrire un message').props.value).toBe('');
  });

  it('n’envoie pas un message vide et limite la saisie à 2 000 caractères', async () => {
    await ouvrir();
    await screen.findByText('Aucun message');
    const champ = screen.getByLabelText('Écrire un message');
    expect(champ.props.maxLength).toBe(2000);
    await ecrire('   ');
    await fireEvent.press(screen.getByText('Envoyer'));
    expect(screen.getByRole('button', { name: 'Envoyer' }).props.accessibilityState).toMatchObject({
      disabled: true,
    });
    expect(api.messagesRecus).toEqual([]);
  });

  it('garde un message non envoyé et le renvoie avec « Réessayer »', async () => {
    api.messagerieEnPanne = true;
    await ouvrir();
    await screen.findByText('Aucun message');
    await ecrire('Rendez-vous à 9 h');
    await fireEvent.press(screen.getByText('Envoyer'));
    expect(await screen.findByText('Non envoyé · Réessayer')).toBeTruthy();
    expect(screen.getByText('Rendez-vous à 9 h')).toBeTruthy();

    api.messagerieEnPanne = false;
    await fireEvent.press(screen.getByText('Non envoyé · Réessayer'));
    await waitFor(() => {
      expect(screen.queryByText('Non envoyé · Réessayer')).toBeNull();
    });
    expect(screen.getAllByText('Rendez-vous à 9 h')).toHaveLength(1);
    expect(api.messagesRecus).toEqual([[GROUPE, 'Rendez-vous à 9 h']]);
  });

  it('refus définitif : pas de « Réessayer », « Retirer » rend le texte à la saisie', async () => {
    api.messagerieEnPanne = 'refus';
    await ouvrir();
    await screen.findByText('Aucun message');
    await ecrire('Je viens aussi');
    await fireEvent.press(screen.getByText('Envoyer'));
    const refus = await screen.findByText('Non envoyé : Tu n’as pas accès à ce groupe. · Retirer');
    expect(screen.queryByText('Non envoyé · Réessayer')).toBeNull();

    await fireEvent.press(refus);
    await waitFor(() => {
      expect(screen.queryByText(/Retirer/)).toBeNull();
    });
    expect(screen.getByLabelText('Écrire un message').props.value).toBe('Je viens aussi');
    expect(api.messagesRecus).toEqual([]);
  });

  it('réponse perdue après enregistrement : « Réessayer » ne double pas le message', async () => {
    api.messagerieEnPanne = 'reponsePerdue';
    await ouvrir();
    await screen.findByText('Aucun message');
    await ecrire('Billets pris');
    await fireEvent.press(screen.getByText('Envoyer'));
    expect(await screen.findByText('Non envoyé · Réessayer')).toBeTruthy();

    api.messagerieEnPanne = false;
    await fireEvent.press(screen.getByText('Non envoyé · Réessayer'));
    await waitFor(() => {
      expect(screen.queryByText('Non envoyé · Réessayer')).toBeNull();
    });
    expect(screen.getAllByText('Billets pris')).toHaveLength(1);
    expect(api.messages.get(GROUPE)).toHaveLength(1);
  });

  it('reçoit en direct le message d’un autre membre, sans rechargement', async () => {
    await ouvrir();
    await screen.findByText('Aucun message');
    await waitFor(() => {
      expect(mockServeur.socket.salons()).toEqual([GROUPE]);
    });
    const lecturesAvant = api.appels().filter((a) => a.endsWith('/messages')).length;

    await act(() => {
      mockServeur.socket.recevoir('message:nouveau', deHugo('Trop bien merci'));
    });

    expect(await screen.findByText('Trop bien merci')).toBeTruthy();
    expect(screen.getByText(/^hugo · /)).toBeTruthy();
    expect(api.appels().filter((a) => a.endsWith('/messages'))).toHaveLength(lecturesAvant);
  });
});
