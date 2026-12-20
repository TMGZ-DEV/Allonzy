// Géocodage des lieux d'activité (T10.1) par Nominatim, le service d'OpenStreetMap : gratuit,
// sans compte ni clé. Règles d'usage respectées : une requête par seconde au plus, agent
// identifié, résultats gardés en cache (table LieuGeocode, voir service.ts).
import { z } from 'zod';

export interface Position {
  latitude: number;
  longitude: number;
}

/** Service externe injoignable, lent ou en erreur : le lieu reste « en attente », sans cache. */
export class ErreurGeocodage extends Error {}

/** Trouve la position d'un lieu dans un pays (code ISO à 2 lettres) ; null : introuvable. */
export interface Geocodeur {
  localiser(lieu: string, paysCode: string): Promise<Position | null>;
}

export const URL_NOMINATIM = 'https://nominatim.openstreetmap.org';
/** Agent exigé par la politique d'usage de Nominatim : il identifie l'application. */
export const AGENT_GEOCODAGE = 'Allonzy/0.0 (application de voyages en groupe)';
/** Politique d'usage : 1 requête par seconde au plus ; marge de 100 ms. */
export const INTERVALLE_GEOCODAGE_MS = 1100;
const DELAI_GEOCODAGE_MS = 5000;
/**
 * Attente maximale d'un tour dans la file commune à tous les groupes : au-delà, le lieu reste
 * « en attente » sans attendre. La file est ainsi bornée à quelques requêtes, même sous la charge.
 */
export const ATTENTE_MAX_GEOCODAGE_MS = 3000;

const schemaReponse = z.array(
  z.object({
    lat: z.coerce.number().min(-90).max(90),
    lon: z.coerce.number().min(-180).max(180),
  }),
);

interface OptionsNominatim {
  url?: string;
  fetch?: typeof fetch;
  intervalleMs?: number;
  /** Horloge et attente, remplacées dans les tests. */
  maintenant?: () => number;
  attendre?: (ms: number) => Promise<void>;
}

export class GeocodeurNominatim implements Geocodeur {
  /** Instant où la prochaine requête peut partir : réservé avant d'attendre, donc sans course. */
  private prochainDepart = 0;

  constructor(private readonly options: OptionsNominatim = {}) {}

  private async attendreTour(): Promise<void> {
    const maintenant = (this.options.maintenant ?? Date.now)();
    const depart = Math.max(maintenant, this.prochainDepart);
    if (depart - maintenant > ATTENTE_MAX_GEOCODAGE_MS) {
      throw new ErreurGeocodage('File du géocodage pleine');
    }
    this.prochainDepart = depart + (this.options.intervalleMs ?? INTERVALLE_GEOCODAGE_MS);
    if (depart > maintenant) {
      const attendre =
        this.options.attendre ??
        ((ms: number) => new Promise<void>((resoudre) => setTimeout(resoudre, ms)));
      await attendre(depart - maintenant);
    }
  }

  async localiser(lieu: string, paysCode: string): Promise<Position | null> {
    await this.attendreTour();
    const url = new URL('/search', this.options.url ?? URL_NOMINATIM);
    url.search = new URLSearchParams({
      q: lieu,
      countrycodes: paysCode.toLowerCase(),
      format: 'jsonv2',
      limit: '1',
    }).toString();
    let reponse: Response;
    try {
      reponse = await (this.options.fetch ?? fetch)(url, {
        headers: { 'User-Agent': AGENT_GEOCODAGE, 'Accept-Language': 'fr' },
        signal: AbortSignal.timeout(DELAI_GEOCODAGE_MS),
      });
    } catch {
      throw new ErreurGeocodage('Nominatim injoignable');
    }
    if (!reponse.ok) throw new ErreurGeocodage(`Nominatim : HTTP ${String(reponse.status)}`);
    const resultats = schemaReponse.safeParse(await reponse.json().catch(() => null));
    if (!resultats.success) throw new ErreurGeocodage('Nominatim : réponse illisible');
    const premier = resultats.data[0];
    return premier ? { latitude: premier.lat, longitude: premier.lon } : null;
  }
}
