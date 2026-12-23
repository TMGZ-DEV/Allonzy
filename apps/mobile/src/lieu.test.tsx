// Choix d'un lieu sur la carte et ouverture dans Google Maps ou Waze (US21) : vraies routes, API simulée.
import type { LieuTrouve } from '@allonzy/shared';
import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import * as SecureStore from 'expo-secure-store';
import { fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';
import path from 'node:path';
import { AccessibilityInfo, Linking } from 'react-native';

import { camera } from './test/carteSimulee';
import { type ApiSimulee, ID_MOI, simulerApi } from './test/apiSimulee';

const SAM = '00000000-0000-4000-8000-00000000000a';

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

beforeEach(async () => {
  api = simulerApi();
  global.fetch = api.fetch;
  await SecureStore.setItemAsync('allonzy.jetonRafraichissement', 'rafraichissement-0');
  api.jetonsValides.add('rafraichissement-0');
  api.membres.set('groupe-1', [
    { utilisateurId: ID_MOI, pseudo: 'lea', role: 'ADMIN' },
    { utilisateurId: SAM, pseudo: 'sam', role: 'MEMBRE' },
  ]);
});

const HAKONE: LieuTrouve = {
  libelle: 'Hakone, Kanagawa, Japon',
  position: { latitude: 35.2324, longitude: 139.1069 },
  emprise: [
    { latitude: 35.17, longitude: 138.97 },
    { latitude: 35.29, longitude: 139.12 },
  ],
};

/** Ouvre le sélecteur du formulaire affiché et lui donne une largeur, comme la mise en page. */
async function ouvrirSelecteur() {
  await fireEvent.press(await screen.findByRole('button', { name: 'Choisir sur la carte' }));
  await fireEvent(await screen.findByTestId('carte'), 'layout', {
    nativeEvent: { layout: { width: 320, height: 320, x: 0, y: 0 } },
  });
}

/** Touche la carte à cette position. */
const toucher = (longitude: number, latitude: number) =>
  fireEvent(screen.getByTestId('carte-fond'), 'press', {
    nativeEvent: { lngLat: [longitude, latitude], point: [0, 0] },
  });

describe('Choix d’un lieu sur la carte', () => {
  it('garde la carte où le doigt la laisse, même une fois le point posé', async () => {
    api.lieux.set('Hakone', [HAKONE]);
    await renderRouter(routes, { initialUrl: '/nouvelle-proposition/groupe-1' });
    await fireEvent.changeText(await screen.findByLabelText('Lieu (facultatif)'), 'Hakone');
    await ouvrirSelecteur();
    camera.easeTo.mockClear();
    const depart = screen.getByTestId('carte-camera').props.initialViewState as unknown;
    await toucher(139.05, 35.23);
    await toucher(139.06, 35.24);
    expect(screen.getByTestId('carte-marqueur').props.lngLat).toEqual([139.06, 35.24]);
    // Poser ou déplacer le point ne commande jamais la vue.
    expect(camera.easeTo).not.toHaveBeenCalled();
    expect(screen.getByTestId('carte-camera').props.initialViewState).toEqual(depart);
  });

  it('cherche un lieu, le choisit et l’envoie avec son point', async () => {
    api.lieux.set('Hakone', [HAKONE]);
    await renderRouter(routes, { initialUrl: '/nouvelle-proposition/groupe-1' });
    await fireEvent.changeText(await screen.findByLabelText('Titre'), 'Onsen');
    await ouvrirSelecteur();
    await fireEvent.changeText(screen.getByLabelText('Chercher une adresse'), ' Hakone ');
    await fireEvent.press(screen.getByRole('button', { name: 'Chercher' }));
    await fireEvent.press(await screen.findByRole('button', { name: HAKONE.libelle }));
    expect(screen.getByTestId('point-choisi')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Utiliser ce lieu' }));
    expect(await screen.findByText('Point exact choisi sur la carte')).toBeTruthy();
    await fireEvent.press(screen.getByText('Proposer l’activité'));
    await waitFor(() => {
      expect(api.propositionsRecues).toEqual([
        [
          'groupe-1',
          {
            titre: 'Onsen',
            description: null,
            lieu: HAKONE.libelle,
            position: HAKONE.position,
          },
        ],
      ]);
    });
  });

  it('pose le point touché et remplit son adresse ; changer le texte retire le point', async () => {
    api.lieux.set('Hakone', [HAKONE]);
    api.adressePoint = 'Route 1, Hakone';
    await renderRouter(routes, { initialUrl: '/nouvelle-proposition/groupe-1' });
    await fireEvent.changeText(await screen.findByLabelText('Titre'), 'Onsen');
    await fireEvent.changeText(screen.getByLabelText('Lieu (facultatif)'), 'Hakone');
    await ouvrirSelecteur();
    // La carte s'ouvre sur le lieu déjà saisi, sans chercher la ville du groupe.
    expect(api.recherchesLieux).toEqual(['Hakone']);
    await toucher(139.05, 35.23);
    expect(await screen.findByDisplayValue('Route 1, Hakone')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Utiliser ce lieu' }));
    expect(await screen.findByText('Point exact choisi sur la carte')).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText('Lieu (facultatif)'), 'Tokyo');
    expect(screen.queryByText('Point exact choisi sur la carte')).toBeNull();
    await fireEvent.press(screen.getByText('Proposer l’activité'));
    await waitFor(() => {
      expect(api.propositionsRecues[0]?.[1]).toMatchObject({ lieu: 'Tokyo', position: null });
    });
  });

  it('pose le point au centre quand un lecteur d’écran active la carte', async () => {
    jest.spyOn(AccessibilityInfo, 'isScreenReaderEnabled').mockResolvedValueOnce(true);
    api.lieux.set('Hakone', [HAKONE]);
    api.adressePoint = 'Centre';
    await renderRouter(routes, { initialUrl: '/nouvelle-proposition/groupe-1' });
    await fireEvent.changeText(await screen.findByLabelText('Titre'), 'Onsen');
    await fireEvent.changeText(screen.getByLabelText('Lieu (facultatif)'), 'Hakone');
    await ouvrirSelecteur();
    await fireEvent.press(await screen.findByTestId('carte-appui'));
    expect(await screen.findByDisplayValue('Centre')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Utiliser ce lieu' }));
    await fireEvent.press(screen.getByText('Proposer l’activité'));
    await waitFor(() => {
      const { latitude, longitude } = api.propositionsRecues[0]?.[1].position ?? {};
      expect(latitude).toBeCloseTo(35.23, 1);
      expect(longitude).toBeCloseTo(139.05, 1);
    });
  });

  it('demande un nom quand le point touché n’a pas d’adresse', async () => {
    await renderRouter(routes, { initialUrl: '/nouvelle-activite/groupe-1' });
    await ouvrirSelecteur();
    await toucher(139.05, 35.23);
    await fireEvent.press(await screen.findByRole('button', { name: 'Utiliser ce lieu' }));
    expect(screen.getByText('Donne un nom à ce lieu')).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText('Nom du lieu'), 'Notre plage');
    await fireEvent.press(screen.getByRole('button', { name: 'Utiliser ce lieu' }));
    expect(await screen.findByDisplayValue('Notre plage')).toBeTruthy();
  });

  it('dit quand la recherche ne trouve rien, et garde la carte', async () => {
    await renderRouter(routes, { initialUrl: '/nouvelle-proposition/groupe-1' });
    await ouvrirSelecteur();
    await fireEvent.changeText(screen.getByLabelText('Chercher une adresse'), 'Xyz');
    await fireEvent.press(screen.getByRole('button', { name: 'Chercher' }));
    expect(await screen.findByText(/^Aucun lieu trouvé/)).toBeTruthy();
    expect(screen.getByTestId('carte')).toBeTruthy();
  });
});

describe('Lieu d’une proposition', () => {
  beforeEach(() => {
    api.propositions.set('groupe-1', [
      {
        id: 'p-1',
        titre: 'Onsen',
        description: null,
        lieu: 'Hakone',
        position: HAKONE.position,
        auteur: { utilisateurId: SAM, pseudo: 'sam' },
        creeLe: '2026-04-13T16:02:00.000Z',
        peutSupprimer: false,
      },
    ]);
  });

  it('s’ouvre dans Google Maps ou Waze, au point choisi', async () => {
    const ouvrir = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
    await renderRouter(routes, { initialUrl: '/groupes/groupe-1/agenda' });
    for (const [appli, lien] of [
      ['Google Maps', /^https:\/\/www\.google\.com\/maps\/.*35\.232400%2C139\.106900$/],
      ['Waze', /^https:\/\/waze\.com\/ul\?ll=35\.232400%2C139\.106900/],
    ] as const) {
      await fireEvent.press(await screen.findByRole('button', { name: /^Ouvrir Hakone/ }));
      await fireEvent.press(await screen.findByRole('button', { name: appli }));
      expect(ouvrir).toHaveBeenLastCalledWith(expect.stringMatching(lien));
      await waitFor(() => {
        expect(screen.queryByText('Ouvrir ce lieu dans')).toBeNull();
      });
    }
    ouvrir.mockRestore();
  });

  it('garde son point quand elle passe au calendrier', async () => {
    await renderRouter(routes, { initialUrl: '/nouvelle-activite/groupe-1?proposition=p-1' });
    expect(await screen.findByText('Point exact choisi sur la carte')).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText('Date'), '03/04/2027');
    await fireEvent.changeText(screen.getByLabelText('Heure'), '10:00');
    await fireEvent.press(screen.getByRole('button', { name: 'Ajouter au calendrier' }));
    await waitFor(() => {
      expect(api.activitesRecues[0]?.[1]).toMatchObject({
        lieu: 'Hakone',
        position: HAKONE.position,
      });
    });
  });
});
