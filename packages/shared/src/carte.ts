// Carte des activités d'un groupe (T10.1) : contrat entre l'API et l'application mobile.

/** Origine d'un élément de la carte : activité du calendrier (T08.1) ou proposition (T05.1). */
export type SourceCarte = 'activite' | 'proposition';

/** Activité ou proposition localisée : son lieu a été trouvé par le géocodage. */
export interface PointCarte {
  source: SourceCarte;
  id: string;
  titre: string;
  lieu: string;
  /** Jour AAAA-MM-JJ et heure HH:MM d'une activité du calendrier ; null pour une proposition. */
  date: string | null;
  heure: string | null;
  description: string | null;
  /** Degrés décimaux (WGS 84). */
  latitude: number;
  longitude: number;
}

/**
 * Pourquoi un élément n'est pas sur la carte : aucun lieu saisi, lieu introuvable, ou
 * localisation pas encore faite (service de géocodage lent ou indisponible : réessayer plus tard).
 */
export type RaisonSansPosition = 'sans-lieu' | 'introuvable' | 'en-attente';

export interface ElementSansPosition {
  source: SourceCarte;
  id: string;
  titre: string;
  lieu: string | null;
  raison: RaisonSansPosition;
}

/**
 * Réponse de GET /groupes/:groupeId/carte : activités du calendrier (ordre chronologique) puis
 * propositions (plus récentes d'abord), réparties entre localisées et non localisées.
 */
export interface CarteGroupe {
  points: PointCarte[];
  sansPosition: ElementSansPosition[];
}

/** Point d'un tracé : [latitude, longitude] en degrés décimaux. */
export type PointTrace = [number, number];

/**
 * Pourquoi un trajet n'est pas calculé : un des deux lieux n'est pas sur la carte, aucun itinéraire
 * routier ne les relie (île, lieu loin d'une route), ou calcul pas encore fait (service lent ou
 * indisponible : réessayer plus tard).
 */
export type RaisonTrajetIncalcule = 'lieu-manquant' | 'sans-itineraire' | 'en-attente';

/** Trajet entre deux activités consécutives du calendrier (T10.2), estimé en voiture. */
export type Trajet = {
  /** Identifiants des activités de départ et d'arrivée. */
  depuisId: string;
  versId: string;
} & (
  | { calcule: true; distanceMetres: number; dureeSecondes: number; trace: PointTrace[] }
  | { calcule: false; raison: RaisonTrajetIncalcule }
);

/** Réponse de GET /groupes/:groupeId/trajets : un trajet par paire d'activités consécutives. */
export interface TrajetsGroupe {
  trajets: Trajet[];
}
