// Tests du géocodeur Nominatim (T10.1), avec un service simulé : aucune requête réelle.
import { describe, expect, it, vi } from 'vitest';

import {
  AGENT_GEOCODAGE,
  ATTENTE_MAX_GEOCODAGE_MS,
  ErreurGeocodage,
  GeocodeurNominatim,
} from './geocodeur';

const reponse = (corps: unknown, status = 200) =>
  new Response(JSON.stringify(corps), { status, headers: { 'Content-Type': 'application/json' } });

describe('GeocodeurNominatim', () => {
  it('interroge Nominatim avec le pays du groupe et un agent identifié, puis lit la position', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>(() =>
      Promise.resolve(reponse([{ lat: '35.0394', lon: '135.7292', display_name: 'Kinkaku-ji' }])),
    );
    const geocodeur = new GeocodeurNominatim({ fetch, url: 'https://exemple.test' });

    await expect(geocodeur.localiser('Kinkaku-ji, Kyoto', 'JP')).resolves.toEqual({
      latitude: 35.0394,
      longitude: 135.7292,
    });
    const [url, init] = fetch.mock.calls[0] ?? [];
    const lue = url as URL;
    expect(lue.origin + lue.pathname).toBe('https://exemple.test/search');
    expect(Object.fromEntries(lue.searchParams)).toEqual({
      q: 'Kinkaku-ji, Kyoto',
      countrycodes: 'jp',
      format: 'jsonv2',
      limit: '1',
    });
    expect(init?.headers).toMatchObject({ 'User-Agent': AGENT_GEOCODAGE });
  });

  it('renvoie null quand le lieu est introuvable', async () => {
    const geocodeur = new GeocodeurNominatim({ fetch: () => Promise.resolve(reponse([])) });
    await expect(geocodeur.localiser('Nulle part', 'FR')).resolves.toBeNull();
  });

  it('signale une panne sans la confondre avec un lieu introuvable', async () => {
    const enErreur = new GeocodeurNominatim({ fetch: () => Promise.resolve(reponse({}, 503)) });
    await expect(enErreur.localiser('Paris', 'FR')).rejects.toBeInstanceOf(ErreurGeocodage);
    const injoignable = new GeocodeurNominatim({
      fetch: () => Promise.reject(new TypeError('fetch failed')),
    });
    await expect(injoignable.localiser('Paris', 'FR')).rejects.toBeInstanceOf(ErreurGeocodage);
    const illisible = new GeocodeurNominatim({
      fetch: () => Promise.resolve(reponse([{ lat: 'abc', lon: '2' }])),
    });
    await expect(illisible.localiser('Paris', 'FR')).rejects.toBeInstanceOf(ErreurGeocodage);
    const horsBornes = new GeocodeurNominatim({
      fetch: () => Promise.resolve(reponse([{ lat: '95', lon: '2' }])),
    });
    await expect(horsBornes.localiser('Paris', 'FR')).rejects.toBeInstanceOf(ErreurGeocodage);
  });

  it('espace les requêtes d’au moins une seconde, même lancées en même temps', async () => {
    let horloge = 1000;
    const attentes: number[] = [];
    const geocodeur = new GeocodeurNominatim({
      fetch: () => Promise.resolve(reponse([])),
      maintenant: () => horloge,
      attendre: (ms) => {
        attentes.push(ms);
        return Promise.resolve();
      },
    });

    await Promise.all([
      geocodeur.localiser('A', 'FR'),
      geocodeur.localiser('B', 'FR'),
      geocodeur.localiser('C', 'FR'),
    ]);
    expect(attentes).toEqual([1100, 2200]);

    horloge += 10_000;
    await geocodeur.localiser('D', 'FR');
    expect(attentes).toHaveLength(2);
  });

  it('refuse d’attendre au-delà de quelques secondes : la file commune reste bornée', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>(() => Promise.resolve(reponse([])));
    const geocodeur = new GeocodeurNominatim({
      fetch,
      maintenant: () => 0,
      attendre: () => Promise.resolve(),
    });
    const tours = Math.floor(ATTENTE_MAX_GEOCODAGE_MS / 1100) + 1;
    const resultats = await Promise.allSettled(
      Array.from({ length: tours + 2 }, () => geocodeur.localiser('Paris', 'FR')),
    );
    expect(resultats.filter((r) => r.status === 'fulfilled')).toHaveLength(tours);
    const refus = resultats.filter((r) => r.status === 'rejected');
    expect(refus).toHaveLength(2);
    expect(refus.every((r) => r.reason instanceof ErreurGeocodage)).toBe(true);
    expect(fetch).toHaveBeenCalledTimes(tours);
  });

  it('cherche plusieurs lieux, avec un nom court et une emprise', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>(() =>
      Promise.resolve(
        reponse([
          {
            lat: '48.8611',
            lon: '2.3380',
            name: 'Musée du Louvre',
            display_name: 'Musée du Louvre, 99, Rue de Rivoli, Paris, France',
            address: { house_number: '99', road: 'Rue de Rivoli', city: 'Paris' },
            boundingbox: ['48.85', '48.87', '2.32', '2.35'],
          },
          {
            lat: '48.85',
            lon: '2.35',
            name: 'Paris',
            display_name: 'Paris, Île-de-France, France métropolitaine, France',
            address: { city: 'Paris' },
            boundingbox: ['48.81', '48.90', '2.22', '2.47'],
          },
        ]),
      ),
    );
    const lieux = await new GeocodeurNominatim({ fetch }).chercher('Louvre', 'FR');
    expect(lieux).toEqual([
      {
        libelle: 'Musée du Louvre, 99 Rue de Rivoli, Paris',
        position: { latitude: 48.8611, longitude: 2.338 },
        emprise: [
          { latitude: 48.85, longitude: 2.32 },
          { latitude: 48.87, longitude: 2.35 },
        ],
      },
      expect.objectContaining({ libelle: 'Paris, Île-de-France, France métropolitaine' }),
    ]);
    expect(Object.fromEntries((fetch.mock.calls[0]?.[0] as URL).searchParams)).toMatchObject({
      q: 'Louvre',
      countrycodes: 'fr',
      limit: '5',
    });
  });

  it('cadre le pays autour de sa position quand son emprise compte des territoires lointains', async () => {
    const fetch = () =>
      Promise.resolve(
        reponse([
          {
            lat: '46.6',
            lon: '1.9',
            name: 'France',
            display_name: 'France',
            boundingbox: ['-50.2', '51.3', '-178.4', '172.3'],
          },
        ]),
      );
    const [france] = await new GeocodeurNominatim({ fetch }).chercher('France', 'FR');
    expect(france?.libelle).toBe('France');
    expect(france?.emprise[0]).toEqual({ latitude: 38.6, longitude: -6.1 });
    expect(france?.emprise[1]).toEqual({ latitude: 54.6, longitude: 9.9 });
  });

  it('nomme un point par son adresse, ou null quand il n’y a rien', async () => {
    const adresse = (corps: unknown) =>
      new GeocodeurNominatim({ fetch: () => Promise.resolve(reponse(corps)) }).adresse({
        latitude: 1,
        longitude: 2,
      });
    await expect(
      adresse({
        name: 'Rue Oberkampf',
        display_name: 'Rue Oberkampf, Paris, France',
        address: { road: 'Rue Oberkampf', city: 'Paris' },
      }),
    ).resolves.toBe('Rue Oberkampf, Paris');
    await expect(adresse({ error: 'Unable to geocode' })).resolves.toBeNull();
    await expect(adresse({ inattendu: true })).rejects.toBeInstanceOf(ErreurGeocodage);
  });
});
