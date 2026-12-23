// Géocodage des lieux d'activité (T10.1) par Nominatim, le service d'OpenStreetMap : gratuit,
// sans compte ni clé. Règles d'usage respectées : une requête par seconde au plus, agent
// identifié, résultats gardés en cache (table LieuGeocode, voir service.ts).
import { type LieuTrouve, type Position, RECHERCHE_LIEU_MAX } from '@allonzy/shared';
import { z } from 'zod';

export type { Position };

/** Service externe injoignable, lent ou en erreur : le lieu reste « en attente », sans cache. */
export class ErreurGeocodage extends Error {}

/** Trouve la position d'un lieu dans un pays (code ISO à 2 lettres) ; null : introuvable. */
export interface Geocodeur {
  localiser(lieu: string, paysCode: string): Promise<Position | null>;
  /** Lieux du pays qui correspondent à la recherche, les plus pertinents d'abord (US21). */
  chercher(recherche: string, paysCode: string): Promise<LieuTrouve[]>;
  /** Nom court de l'adresse à cette position ; null : aucune connue (pleine mer). */
  adresse(position: Position): Promise<string | null>;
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

/** Lieux proposés par recherche : de quoi choisir, sans remplir l'écran d'un téléphone. */
export const LIEUX_PAR_RECHERCHE = 5;

const latitude = z.coerce.number().min(-90).max(90);
const longitude = z.coerce.number().min(-180).max(180);

const schemaReponse = z.array(z.object({ lat: latitude, lon: longitude }));

const schemaNom = z.object({
  name: z.string().nullish(),
  display_name: z.string(),
  address: z.record(z.string(), z.string()).default({}),
});
const schemaRecherche = z.array(
  schemaNom.extend({
    lat: latitude,
    lon: longitude,
    /** Sud, nord, ouest, est. */
    boundingbox: z.tuple([latitude, latitude, longitude, longitude]),
  }),
);
/** Au-delà de cette étendue, en degrés, l'emprise compte des territoires lointains. */
const ETENDUE_MAX = 50;

/**
 * Coins à cadrer. L'emprise de la France va des Antilles à la Réunion, celle des États-Unis fait le
 * tour du monde : leur milieu tombe en mer. On cadre alors une région autour de la position.
 */
function emprise({
  lat,
  lon,
  boundingbox: [sud, nord, ouest, est],
}: z.infer<typeof schemaRecherche>[number]): [Position, Position] {
  if (nord - sud <= ETENDUE_MAX && est - ouest <= ETENDUE_MAX) {
    return [
      { latitude: sud, longitude: ouest },
      { latitude: nord, longitude: est },
    ];
  }
  return [
    { latitude: Math.max(-90, lat - 8), longitude: Math.max(-180, lon - 8) },
    { latitude: Math.min(90, lat + 8), longitude: Math.min(180, lon + 8) },
  ];
}

/** Nominatim répond 200 avec un champ `error` quand il n'y a rien à cette position. */
const schemaAdresse = z.union([schemaNom, z.object({ error: z.string() })]);

/**
 * Nom court d'un lieu : « Musée du Louvre, 99 Rue de Rivoli, Paris ». Quand l'adresse est trop
 * pauvre (une ville, un quartier sans rue), les trois premiers éléments du nom complet.
 */
function nomCourt({ name, display_name: complet, address: a }: z.infer<typeof schemaNom>): string {
  const voie = a.road && [a.house_number, a.road].filter(Boolean).join(' ');
  const ville = a.city ?? a.town ?? a.village ?? a.municipality;
  // Une rue porte déjà son nom dans la voie.
  const morceaux = [name === a.road ? null : name, voie, ville].filter(Boolean);
  const uniques = [...new Set(morceaux)];
  const texte =
    uniques.length > 1 ? uniques.join(', ') : complet.split(', ').slice(0, 3).join(', ');
  return texte.slice(0, RECHERCHE_LIEU_MAX).trim();
}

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

  /** Une requête à Nominatim, à son tour ; toute panne ou réponse illisible lève ErreurGeocodage. */
  private async demander<T>(
    chemin: string,
    parametres: Record<string, string>,
    schema: z.ZodType<T>,
  ): Promise<T> {
    await this.attendreTour();
    const url = new URL(chemin, this.options.url ?? URL_NOMINATIM);
    url.search = new URLSearchParams({ ...parametres, format: 'jsonv2' }).toString();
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
    const resultat = schema.safeParse(await reponse.json().catch(() => null));
    if (!resultat.success) throw new ErreurGeocodage('Nominatim : réponse illisible');
    return resultat.data;
  }

  async localiser(lieu: string, paysCode: string): Promise<Position | null> {
    const [premier] = await this.demander(
      '/search',
      { q: lieu, countrycodes: paysCode.toLowerCase(), limit: '1' },
      schemaReponse,
    );
    return premier ? { latitude: premier.lat, longitude: premier.lon } : null;
  }

  async chercher(recherche: string, paysCode: string): Promise<LieuTrouve[]> {
    const lieux = await this.demander(
      '/search',
      {
        q: recherche,
        countrycodes: paysCode.toLowerCase(),
        limit: String(LIEUX_PAR_RECHERCHE),
        addressdetails: '1',
      },
      schemaRecherche,
    );
    return lieux.map((l) => ({
      libelle: nomCourt(l),
      position: { latitude: l.lat, longitude: l.lon },
      emprise: emprise(l),
    }));
  }

  async adresse({ latitude: lat, longitude: lon }: Position): Promise<string | null> {
    const trouvee = await this.demander(
      '/reverse',
      { lat: String(lat), lon: String(lon), addressdetails: '1' },
      schemaAdresse,
    );
    return 'error' in trouvee ? null : nomCourt(trouvee);
  }
}
