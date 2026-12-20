// Calcul des trajets en voiture entre activités (T10.2) par le serveur OSRM de FOSSGIS
// (routing.openstreetmap.de, celui du site openstreetmap.org) : gratuit, sans compte ni clé.
// Règles d'usage respectées : une requête par seconde au plus, agent identifié, résultats gardés
// en cache (voir trajets.ts).
import type { PointTrace } from '@allonzy/shared';
import { z } from 'zod';

import { AGENT_GEOCODAGE, ATTENTE_MAX_GEOCODAGE_MS, INTERVALLE_GEOCODAGE_MS } from './geocodeur';
import type { Position } from './geocodeur';

/** Distance et durée d'un trajet, avec son tracé simplifié. */
export interface Etape {
  distanceMetres: number;
  dureeSecondes: number;
  trace: PointTrace[];
}

/** Service injoignable, lent ou en erreur : les trajets restent « en attente », sans cache. */
export class ErreurItineraire extends Error {}

/**
 * Calcule l'itinéraire passant par `positions` dans l'ordre : une étape par paire consécutive,
 * ou null si aucun itinéraire routier ne relie l'ensemble.
 */
export interface CalculateurItineraire {
  calculer(positions: Position[]): Promise<Etape[] | null>;
}

export const URL_OSRM = 'https://routing.openstreetmap.de/routed-car';
const DELAI_ITINERAIRE_MS = 8000;
/** Taille maximale d'une réponse lue : une réponse démesurée est traitée comme une panne. */
export const TAILLE_REPONSE_MAX = 2 * 1024 * 1024;
/** Bornes du schéma de réponse, larges pour 20 trajets en voiture. */
const POINTS_ETAPE_MAX = 20_000;
/** Points gardés au plus par tracé : assez pour suivre les routes à l'écran, réponse légère. */
export const POINTS_TRACE_MAX = 150;

const schemaCoordonnee = z.tuple([z.number().min(-180).max(180), z.number().min(-90).max(90)]);
const schemaReponse = z.object({
  code: z.string(),
  routes: z
    .array(
      z.object({
        legs: z.array(
          z.object({
            distance: z.number().nonnegative(),
            duration: z.number().nonnegative(),
            steps: z
              .array(
                z.object({
                  geometry: z.object({
                    coordinates: z.array(schemaCoordonnee).max(POINTS_ETAPE_MAX),
                  }),
                }),
              )
              .max(POINTS_ETAPE_MAX),
          }),
        ),
      }),
    )
    .optional(),
});
/** Codes d'OSRM pour « pas d'itinéraire » : lieux non reliés, ou trop loin d'une route. */
const SANS_ITINERAIRE = new Set(['NoRoute', 'NoSegment']);

/** Garde au plus `max` points, régulièrement espacés, en conservant le premier et le dernier. */
export function simplifier(points: PointTrace[], max = POINTS_TRACE_MAX): PointTrace[] {
  if (points.length <= max) return points;
  const pas = (points.length - 1) / (max - 1);
  return Array.from({ length: max }, (_, i) => points[Math.round(i * pas)]).filter(
    (p): p is PointTrace => p !== undefined,
  );
}

const arrondi = (n: number) => Math.round(n * 1e5) / 1e5;

interface OptionsOsrm {
  url?: string;
  fetch?: typeof fetch;
  intervalleMs?: number;
  /** Horloge et attente, remplacées dans les tests. */
  maintenant?: () => number;
  attendre?: (ms: number) => Promise<void>;
}

export class ItineraireOsrm implements CalculateurItineraire {
  /** Instant où la prochaine requête peut partir : réservé avant d'attendre, donc sans course. */
  private prochainDepart = 0;

  constructor(private readonly options: OptionsOsrm = {}) {}

  private async attendreTour(): Promise<void> {
    const maintenant = (this.options.maintenant ?? Date.now)();
    const depart = Math.max(maintenant, this.prochainDepart);
    if (depart - maintenant > ATTENTE_MAX_GEOCODAGE_MS) {
      throw new ErreurItineraire('File des itinéraires pleine');
    }
    this.prochainDepart = depart + (this.options.intervalleMs ?? INTERVALLE_GEOCODAGE_MS);
    if (depart > maintenant) {
      const attendre =
        this.options.attendre ??
        ((ms: number) => new Promise<void>((resoudre) => setTimeout(resoudre, ms)));
      await attendre(depart - maintenant);
    }
  }

  async calculer(positions: Position[]): Promise<Etape[] | null> {
    await this.attendreTour();
    // OSRM attend « longitude,latitude » ; les positions viennent du géocodage, jamais du client.
    const chemin = positions
      .map((p) => `${String(arrondi(p.longitude))},${String(arrondi(p.latitude))}`)
      .join(';');
    const url = new URL(`${this.options.url ?? URL_OSRM}/route/v1/driving/${chemin}`);
    url.search = new URLSearchParams({
      overview: 'false',
      steps: 'true',
      geometries: 'geojson',
    }).toString();
    let reponse: Response;
    try {
      reponse = await (this.options.fetch ?? fetch)(url, {
        headers: { 'User-Agent': AGENT_GEOCODAGE },
        signal: AbortSignal.timeout(DELAI_ITINERAIRE_MS),
        // Hôte fixe : un détour inattendu est refusé.
        redirect: 'error',
      });
    } catch {
      throw new ErreurItineraire('OSRM injoignable');
    }
    if (Number(reponse.headers.get('content-length') ?? 0) > TAILLE_REPONSE_MAX) {
      throw new ErreurItineraire('OSRM : réponse trop grande');
    }
    const texte = await reponse.text().catch(() => '');
    if (texte.length > TAILLE_REPONSE_MAX) throw new ErreurItineraire('OSRM : réponse trop grande');
    let json: unknown = null;
    try {
      json = JSON.parse(texte);
    } catch {
      // Réponse illisible : traitée comme une panne ci-dessous.
    }
    const corps = schemaReponse.safeParse(json);
    // « Pas d'itinéraire » n'est cru que d'OSRM lui-même (200 ou 400), pas d'un relais en erreur.
    const statutOsrm = reponse.status === 200 || reponse.status === 400;
    if (statutOsrm && corps.success && SANS_ITINERAIRE.has(corps.data.code)) return null;
    const legs =
      corps.success && corps.data.code === 'Ok' ? corps.data.routes?.[0]?.legs : undefined;
    if (!reponse.ok || legs?.length !== positions.length - 1) {
      throw new ErreurItineraire(`OSRM : HTTP ${String(reponse.status)} ou réponse illisible`);
    }
    return legs.map((leg, i) => {
      const depart = positions[i];
      const arrivee = positions[i + 1];
      if (!depart || !arrivee) throw new ErreurItineraire('OSRM : étapes incohérentes');
      // Le tracé part du lieu lui-même, puis suit les routes depuis le point routier le plus proche.
      const points: PointTrace[] = [
        [depart.latitude, depart.longitude],
        ...leg.steps.flatMap((s) =>
          s.geometry.coordinates.map(([lon, lat]): PointTrace => [arrondi(lat), arrondi(lon)]),
        ),
        [arrivee.latitude, arrivee.longitude],
      ];
      return {
        distanceMetres: Math.round(leg.distance),
        dureeSecondes: Math.round(leg.duration),
        trace: simplifier(points),
      };
    });
  }
}
