// Carte des activités d'un groupe (T10.1) et choix d'un lieu sur la carte (US21) : contrat entre
// l'API et l'application mobile.
import { z } from 'zod';

import { sansCaractereNul } from './formats';

export const schemaLatitude = z.number('Latitude attendue').min(-90).max(90);
export const schemaLongitude = z.number('Longitude attendue').min(-180).max(180);

/** Point choisi sur la carte, en degrés décimaux (WGS 84). */
export const schemaPosition = z.strictObject({
  latitude: schemaLatitude,
  longitude: schemaLongitude,
});
export type Position = z.infer<typeof schemaPosition>;

/** Point facultatif d'une proposition ou d'une activité ; absent, il devient null. */
export const positionFacultative = schemaPosition
  .nullish()
  .transform((position) => position ?? null);

/** Un point sans nom de lieu serait invisible dans l'agenda : il est refusé. */
export const positionAvecLieu = [
  (corps: { lieu: string | null; position: Position | null }) =>
    corps.position === null || corps.lieu !== null,
  { path: ['lieu'], message: 'Donne un nom au lieu choisi sur la carte' },
] as const satisfies [unknown, { path: string[]; message: string }];

/** Longueur maximale d'une recherche de lieu, la même que celle d'un lieu saisi. */
export const RECHERCHE_LIEU_MAX = 120;

/** Paramètres de GET /groupes/:groupeId/lieux. */
export const schemaRechercheLieux = z.strictObject({
  recherche: z
    .string('Lieu à chercher attendu')
    .trim()
    .min(1, 'Écris un lieu à chercher')
    .max(RECHERCHE_LIEU_MAX, `${String(RECHERCHE_LIEU_MAX)} caractères au plus`)
    .refine(sansCaractereNul, 'Caractère non autorisé'),
});

/** Lieu trouvé dans le pays du groupe. */
export interface LieuTrouve {
  /** Nom court, prêt à remplir le champ « Lieu ». */
  libelle: string;
  position: Position;
  /** Coins sud-ouest et nord-est du lieu, pour cadrer la carte : une ville, un pays, un musée. */
  emprise: [Position, Position];
}

/** Réponse de GET /groupes/:groupeId/lieux : les plus pertinents d'abord. */
export interface ListeLieux {
  lieux: LieuTrouve[];
}

/** Réponse de GET /groupes/:groupeId/lieux/adresse ; null : aucune adresse connue à ce point. */
export interface AdressePoint {
  libelle: string | null;
}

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
