// Tests du géocodeur Nominatim (T10.1), avec un service simulé : aucune requête réelle.
import { describe, expect, it, vi } from 'vitest';

import { AGENT_GEOCODAGE, ErreurGeocodage, GeocodeurNominatim } from './geocodeur';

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
    const lue = new URL(String(url));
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
});
