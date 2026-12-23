// Carte des activités du groupe (T10.1), ouverte depuis l'onglet Plus : vraies routes, API simulée.
import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import * as SecureStore from 'expo-secure-store';
import { fireEvent, renderRouter, screen, waitFor, within } from 'expo-router/testing-library';
import path from 'node:path';

import { carteDisponible } from './carte/moduleNatif';
import { camera } from './test/carteSimulee';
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

/** Simule la mise en page : la carte attend sa largeur pour se cadrer. */
async function poserLargeur() {
  await fireEvent(await screen.findByTestId('carte'), 'layout', {
    nativeEvent: { layout: { width: 360, height: 320, x: 0, y: 0 } },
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
          description: 'Entrée gratuite',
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
    // Le lieu choisi est dessiné en dernier, au-dessus des autres.
    const places = () =>
      screen.getAllByTestId('carte-marqueur').map((m) => m.props.lngLat as unknown);
    expect(places()).toEqual([
      [135.5262, 34.6873],
      [135.7292, 35.0394],
    ]);
    expect(screen.getByTestId('carte-fond').props.dragPan).toBe(true);
    // Le premier lieu est choisi d'office.
    const fiche = within(screen.getByTestId('fiche-lieu'));
    expect(fiche.getByText('Temple d’or')).toBeTruthy();
    expect(fiche.getByText('Kinkaku-ji, Kyoto · sam. 3 avr., 14:30')).toBeTruthy();
    expect(fiche.getByText('Arriver tôt')).toBeTruthy();
    expect(
      screen.getByLabelText('Temple d’or, Kinkaku-ji, Kyoto').props.accessibilityState,
    ).toEqual(expect.objectContaining({ selected: true }));

    await fireEvent.press(screen.getByLabelText('Château, Château d’Osaka'));
    expect(places()).toEqual([
      [135.7292, 35.0394],
      [135.5262, 34.6873],
    ]);
    const autre = within(screen.getByTestId('fiche-lieu'));
    expect(autre.getByText('Château')).toBeTruthy();
    expect(autre.getByText('Château d’Osaka · Proposition')).toBeTruthy();
    expect(autre.queryByText('Arriver tôt')).toBeNull();
    const description = () => autre.getByText('Entrée gratuite');
    expect(description().props.numberOfLines).toBe(4);
    await fireEvent.press(description());
    expect(description().props.numberOfLines).toBeUndefined();

    // La ligne sous la carte choisit aussi le lieu.
    await fireEvent.press(screen.getByText('Temple d’or'));
    expect(within(screen.getByTestId('fiche-lieu')).getByText('Temple d’or')).toBeTruthy();
  });

  it('se recadre à la demande, et le dit quand l’app installée ne sait pas l’afficher', async () => {
    const lieu = {
      source: 'activite' as const,
      id: 'a-1',
      titre: 'Temple d’or',
      lieu: 'Kinkaku-ji, Kyoto',
      date: '2027-04-03',
      heure: '14:30',
      description: null,
      latitude: 35.0394,
      longitude: 135.7292,
    };
    api.cartes.set('groupe-1', { points: [lieu], sansPosition: [] });
    camera.easeTo.mockClear();
    const { unmount } = await ouvrir();
    await poserLargeur();
    expect(camera.easeTo).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByRole('button', { name: 'Voir tous les lieux' }));
    expect(camera.easeTo).toHaveBeenCalledTimes(1);
    await fireEvent.press(screen.getByRole('button', { name: 'Zoomer' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Zoomer' }));
    // Lieu seul au zoom 13 de MapLibre : deux appuis rapides comptent double.
    expect(camera.zoomTo).toHaveBeenLastCalledWith(15, { duration: 250 });
    await unmount();

    jest.mocked(carteDisponible).mockReturnValue(false);
    try {
      await ouvrir();
      expect(await screen.findByText(/^La carte ne s’affiche pas dans cette version/)).toBeTruthy();
      expect(screen.getByText('Sur la carte')).toBeTruthy();
    } finally {
      jest.mocked(carteDisponible).mockReturnValue(true);
    }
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
    expect(screen.getByText('Aucun lieu indiqué')).toBeTruthy();
    expect(screen.getByText('Quelque part · Lieu introuvable sur la carte')).toBeTruthy();
    expect(screen.getByText('Proposition')).toBeTruthy();
    expect(
      screen.getByText('Arima · Localisation en cours : tire vers le bas pour rafraîchir'),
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
    expect((await screen.findByTestId('carte-trajets')).props.data).toMatchObject({
      geometry: {
        coordinates: [
          [
            [135.76, 35.01],
            [135.8, 34.68],
          ],
        ],
      },
    });
    expect(screen.getByText('Trajets')).toBeTruthy();
    expect(screen.getByText('1 → 2')).toBeTruthy();
    expect(screen.getByText('45,6 km · 1 h 05 en voiture')).toBeTruthy();
    expect(screen.getByText('Aucun itinéraire par la route entre ces deux lieux')).toBeTruthy();
    expect(screen.getByText('3 → Repas')).toBeTruthy();
    expect(
      screen.getByText('Trajet non calculé : un des deux lieux n’est pas sur la carte'),
    ).toBeTruthy();
    expect(screen.getByText('Aucun lieu indiqué')).toBeTruthy();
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
