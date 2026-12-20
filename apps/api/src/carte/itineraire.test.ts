// Tests du calcul d'itinéraire par OSRM (T10.2), avec un service simulé : aucune requête réelle.
import { describe, expect, it, vi } from 'vitest';

import { AGENT_GEOCODAGE } from './geocodeur';
import { ErreurItineraire, ItineraireOsrm, POINTS_TRACE_MAX, simplifier } from './itineraire';

const reponse = (corps: unknown, status = 200) =>
  new Response(JSON.stringify(corps), { status, headers: { 'Content-Type': 'application/json' } });

const kyoto = { latitude: 35.0394, longitude: 135.7292 };
const inari = { latitude: 34.9671, longitude: 135.7727 };
const nara = { latitude: 34.685, longitude: 135.805 };

const etape = (distance: number, duration: number, coordinates: [number, number][]) => ({
  distance,
  duration,
  steps: [{ geometry: { coordinates } }],
});

describe('ItineraireOsrm', () => {
  it('demande toute la chaîne en une requête et rend une étape par paire', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>(() =>
      Promise.resolve(
        reponse({
          code: 'Ok',
          routes: [
            {
              legs: [
                etape(10234.6, 1500.2, [
                  [135.73, 35.04],
                  [135.77, 34.97],
                ]),
                etape(40000, 2400, [[135.8, 34.69]]),
              ],
            },
          ],
        }),
      ),
    );
    const osrm = new ItineraireOsrm({ fetch, url: 'https://exemple.test/routed-car' });

    const etapes = await osrm.calculer([kyoto, inari, nara]);

    expect(etapes).toEqual([
      {
        distanceMetres: 10235,
        dureeSecondes: 1500,
        trace: [
          [35.0394, 135.7292],
          [35.04, 135.73],
          [34.97, 135.77],
          [34.9671, 135.7727],
        ],
      },
      {
        distanceMetres: 40000,
        dureeSecondes: 2400,
        trace: [
          [34.9671, 135.7727],
          [34.69, 135.8],
          [34.685, 135.805],
        ],
      },
    ]);
    const [url, init] = fetch.mock.calls[0] ?? [];
    const lue = url as URL;
    expect(lue.origin + lue.pathname).toBe(
      'https://exemple.test/routed-car/route/v1/driving/135.7292,35.0394;135.7727,34.9671;135.805,34.685',
    );
    expect(lue.searchParams.get('steps')).toBe('true');
    expect(init?.headers).toMatchObject({ 'User-Agent': AGENT_GEOCODAGE });
  });

  it('renvoie null quand aucun itinéraire ne relie les lieux', async () => {
    for (const code of ['NoRoute', 'NoSegment']) {
      const osrm = new ItineraireOsrm({
        fetch: () => Promise.resolve(reponse({ code, message: 'Impossible' }, 400)),
      });
      await expect(osrm.calculer([kyoto, inari])).resolves.toBeNull();
    }
  });

  it('signale une panne : service injoignable, erreur ou réponse illisible', async () => {
    const pannes: (() => Promise<Response>)[] = [
      () => Promise.reject(new TypeError('réseau')),
      () => Promise.resolve(reponse({ code: 'TooBig' }, 400)),
      () => Promise.resolve(new Response('<html>', { status: 502 })),
      // « Pas d'itinéraire » renvoyé par un relais en erreur : pas cru.
      () => Promise.resolve(reponse({ code: 'NoRoute' }, 502)),
      // Réponse annoncée démesurée.
      () =>
        Promise.resolve(
          new Response('{}', { status: 200, headers: { 'Content-Length': '99999999' } }),
        ),
      // Moins d'étapes que de paires demandées.
      () => Promise.resolve(reponse({ code: 'Ok', routes: [{ legs: [] }] })),
    ];
    for (const fetch of pannes) {
      const osrm = new ItineraireOsrm({ fetch });
      await expect(osrm.calculer([kyoto, inari])).rejects.toBeInstanceOf(ErreurItineraire);
    }
  });

  it('espace les requêtes et refuse d’attendre trop longtemps', async () => {
    const attentes: number[] = [];
    const osrm = new ItineraireOsrm({
      fetch: () => Promise.resolve(reponse({ code: 'NoRoute' }, 400)),
      maintenant: () => 0,
      attendre: (ms) => {
        attentes.push(ms);
        return Promise.resolve();
      },
      intervalleMs: 1000,
    });
    await osrm.calculer([kyoto, inari]);
    await osrm.calculer([kyoto, inari]);
    expect(attentes).toEqual([1000]);
    await osrm.calculer([kyoto, inari]);
    await osrm.calculer([kyoto, inari]);
    await expect(osrm.calculer([kyoto, inari])).rejects.toBeInstanceOf(ErreurItineraire);
  });
});

describe('simplifier', () => {
  it('garde le premier et le dernier point et borne le nombre de points', () => {
    const points = Array.from({ length: 1000 }, (_, i): [number, number] => [i, i]);
    const simple = simplifier(points);
    expect(simple).toHaveLength(POINTS_TRACE_MAX);
    expect(simple[0]).toEqual([0, 0]);
    expect(simple.at(-1)).toEqual([999, 999]);
    expect(simplifier(points.slice(0, 3))).toHaveLength(3);
  });
});
