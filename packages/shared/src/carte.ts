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
