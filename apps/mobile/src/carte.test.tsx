// Carte des activités du groupe (T10.1), ouverte depuis l'onglet Plus : vraies routes, API simulée.
import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import * as SecureStore from 'expo-secure-store';
import { act, fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';
import path from 'node:path';
import type { LayoutChangeEvent } from 'react-native';

import { type ApiSimulee, ID_MOI, simulerApi } from './test/apiSimulee';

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
  api.membres.set('groupe-1', [{ utilisateurId: ID_MOI, pseudo: 'lea', role: 'ADMIN' }]);
});

const ouvrir = () => renderRouter(routes, { initialUrl: '/carte/groupe-1' });

/**
 * Simule la mise en page : la carte attend sa largeur pour placer tuiles et marqueurs. Appel direct
 * de onLayout : fireEvent ignore les événements d'une vue dont le PanResponder refuse le toucher.
 */
async function poserLargeur() {
  const carte = await screen.findByTestId('carte-tuiles');
  const onLayout = carte.props.onLayout as (e: LayoutChangeEvent) => void;
  await act(() => {
    onLayout({
      nativeEvent: { layout: { width: 360, height: 320, x: 0, y: 0 } },
    } as LayoutChangeEvent);
  });
}

describe('Carte des activités', () => {
  it('s’ouvre depuis l’onglet Plus', async () => {
    await renderRouter(routes, { initialUrl: '/groupes/groupe-1/plus' });
    await fireEvent.press(await screen.findByText('Carte des activités'));
    expect(await screen.findByText('Aucun lieu sur la carte')).toBeTruthy();
  });

  it('montre un marqueur par lieu localisé ; le toucher affiche le détail de l’activité', async () => {
    api.cartes.set('groupe-1', {
      points: [
        {
          source: 'activite',
          id: 'a-1',
          titre: 'Temple d’or',
          lieu: 'Kinkaku-ji, Kyoto',
          date: '2027-04-03',
          heure: '14:30',
          description: 'Arriver tôt',
          latitude: 35.0394,
          longitude: 135.7292,
        },
        {
          source: 'proposition',
          id: 'p-1',
          titre: 'Château',
          lieu: 'Château d’Osaka',
          date: null,
          heure: null,
          description: null,
          latitude: 34.6873,
          longitude: 135.5262,
        },
      ],
      sansPosition: [],
    });
    await ouvrir();
    await poserLargeur();
    expect(screen.getByTestId('marqueur-activite-a-1')).toBeTruthy();
    expect(screen.getByTestId('marqueur-proposition-p-1')).toBeTruthy();
    expect(screen.queryByText('Arriver tôt')).toBeNull();

    await fireEvent.press(screen.getByLabelText('Temple d’or, Kinkaku-ji, Kyoto'));
    expect(screen.getByText('Activité · sam. 3 avr. 2027 à 14:30')).toBeTruthy();
    expect(screen.getByText('Arriver tôt')).toBeTruthy();
    expect(
      screen.getByLabelText('Temple d’or, Kinkaku-ji, Kyoto').props.accessibilityState,
    ).toEqual(expect.objectContaining({ selected: true }));

    await fireEvent.press(screen.getByText('2. Château'));
    expect(screen.getByRole('header', { name: 'Château' })).toBeTruthy();
    expect(screen.queryByText('Arriver tôt')).toBeNull();
  });

  it('signale les activités sans lieu exploitable, sans empêcher l’affichage de la carte', async () => {
    api.cartes.set('groupe-1', {
      points: [
        {
          source: 'activite',
          id: 'a-1',
          titre: 'Temple d’or',
          lieu: 'Kinkaku-ji, Kyoto',
          date: '2027-04-03',
          heure: '14:30',
          description: null,
          latitude: 35.0394,
          longitude: 135.7292,
        },
      ],
      sansPosition: [
        { source: 'activite', id: 'a-2', titre: 'Repas', lieu: null, raison: 'sans-lieu' },
        {
          source: 'proposition',
          id: 'p-2',
          titre: 'Bar caché',
          lieu: 'Quelque part',
          raison: 'introuvable',
        },
        { source: 'activite', id: 'a-3', titre: 'Onsen', lieu: 'Arima', raison: 'en-attente' },
      ],
    });
    await ouvrir();
    await poserLargeur();
    expect(screen.getByTestId('marqueur-activite-a-1')).toBeTruthy();
    expect(screen.getByText('Pas sur la carte')).toBeTruthy();
    expect(screen.getByText('Activité — Aucun lieu indiqué')).toBeTruthy();
    expect(
      screen.getByText(
        'Proposition · Quelque part — Lieu introuvable : précise-le (ville, adresse)',
      ),
    ).toBeTruthy();
    expect(
      screen.getByText(
        'Activité · Arima — Localisation en cours : tire vers le bas pour rafraîchir',
      ),
    ).toBeTruthy();
  });

  it('liste les éléments sans lieu même quand aucun n’est sur la carte', async () => {
    api.cartes.set('groupe-1', {
      points: [],
      sansPosition: [
        { source: 'activite', id: 'a-2', titre: 'Repas', lieu: null, raison: 'sans-lieu' },
      ],
    });
    await ouvrir();
    expect(await screen.findByText('Aucun lieu sur la carte')).toBeTruthy();
    expect(screen.getByText('Repas')).toBeTruthy();
  });
  it('trace les trajets entre activités et affiche distance, durée ou la raison d’un échec', async () => {
    const activite = (id: string, titre: string, latitude: number, longitude: number) => ({
      source: 'activite' as const,
      id,
      titre,
      lieu: titre,
      date: '2027-04-03',
      heure: '10:00',
      description: null,
      latitude,
      longitude,
    });
    api.cartes.set('groupe-1', {
      points: [
        activite('a-1', 'Kyoto', 35.01, 135.76),
        activite('a-2', 'Nara', 34.68, 135.8),
        activite('a-3', 'Okinawa', 26.21, 127.68),
      ],
      sansPosition: [
        { source: 'activite', id: 'a-4', titre: 'Repas', lieu: null, raison: 'sans-lieu' },
      ],
    });
    api.trajets.set('groupe-1', {
      trajets: [
        {
          depuisId: 'a-1',
          versId: 'a-2',
          calcule: true,
          distanceMetres: 45_600,
          dureeSecondes: 3_900,
          trace: [
            [35.01, 135.76],
            [34.68, 135.8],
          ],
        },
        { depuisId: 'a-2', versId: 'a-3', calcule: false, raison: 'sans-itineraire' },
        { depuisId: 'a-3', versId: 'a-4', calcule: false, raison: 'lieu-manquant' },
      ],
    });
    await ouvrir();
    await poserLargeur();
    expect(await screen.findByTestId('carte-trajets')).toBeTruthy();
    expect(screen.getByText('Trajets')).toBeTruthy();
    expect(screen.getByText('Kyoto → Nara')).toBeTruthy();
    expect(screen.getByText('45,6 km · 1 h 05 en voiture')).toBeTruthy();
    expect(screen.getByText('Aucun itinéraire par la route entre ces deux lieux')).toBeTruthy();
    expect(screen.getByText('Okinawa → Repas')).toBeTruthy();
    expect(
      screen.getByText('Trajet non calculé : un des deux lieux n’est pas sur la carte'),
    ).toBeTruthy();
  });
  it('signale des trajets indisponibles et permet de réessayer', async () => {
    api.cartes.set('groupe-1', {
      points: [
        {
          source: 'activite',
          id: 'a-1',
          titre: 'Kyoto',
          lieu: 'Kyoto',
          date: '2027-04-03',
          heure: '10:00',
          description: null,
          latitude: 35.01,
          longitude: 135.76,
        },
      ],
      sansPosition: [],
    });
    const fetchNormal = api.fetch;
    let enPanne = true;
    global.fetch = (entree: Parameters<typeof fetch>[0], init?: RequestInit) =>
      enPanne && new Request(entree).url.endsWith('/trajets')
        ? Promise.resolve(new Response('{}', { status: 503 }))
        : fetchNormal(entree, init);
    await ouvrir();
    expect(await screen.findByText(/^Trajets indisponibles/, {}, { timeout: 5000 })).toBeTruthy();

    enPanne = false;
    api.trajets.set('groupe-1', { trajets: [] });
    await fireEvent.press(screen.getByText('Réessayer'));
    await waitFor(() => {
      expect(screen.queryByText(/^Trajets indisponibles/)).toBeNull();
    });
  });
});
