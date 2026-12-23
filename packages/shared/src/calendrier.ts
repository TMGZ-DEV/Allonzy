// Calendrier commun d'un groupe (T08.1) : contrat entre l'API et l'application mobile.
import { z } from 'zod';

import { type Position, positionAvecLieu, positionFacultative } from './carte';
import { sansCaractereNul, schemaJour } from './formats';

export const TITRE_ACTIVITE_MAX = 80;
export const LIEU_ACTIVITE_MAX = 120;
export const DESCRIPTION_ACTIVITE_MAX = 1000;

/** Heure locale du voyage, sans fuseau, au format HH:MM sur 24 heures (« 09:30 »). */
export const schemaHeure = z
  .string('Heure au format HH:MM')
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Heure au format HH:MM');

/** Texte facultatif : espaces de début et de fin retirés ; vide ou absent, il devient null. */
const texteFacultatif = (max: number) =>
  z
    .string('Texte attendu')
    .trim()
    .max(max, `${String(max)} caractères au plus`)
    .refine(sansCaractereNul, 'Caractère non autorisé')
    .nullish()
    .transform((texte) => (texte === '' ? null : (texte ?? null)));

/**
 * Corps de POST /groupes/:groupeId/activites : titre, jour (AAAA-MM-JJ) et heure obligatoires,
 * lieu et description facultatifs.
 */
export const schemaCreationActivite = z
  .strictObject({
    titre: z
      .string('Donne un titre à l’activité')
      .trim()
      .min(1, 'Donne un titre à l’activité')
      .max(TITRE_ACTIVITE_MAX, `${String(TITRE_ACTIVITE_MAX)} caractères au plus`)
      .refine(sansCaractereNul, 'Caractère non autorisé'),
    // Années bornées : une année 0000 serait refusée par PostgreSQL (erreur 500 au lieu de 400).
    date: schemaJour.refine(
      (jour) => jour >= '2000-01-01' && jour <= '2100-12-31',
      'Date entre 2000 et 2100',
    ),
    heure: schemaHeure,
    lieu: texteFacultatif(LIEU_ACTIVITE_MAX),
    /** Point choisi sur la carte (US21) ; il exige un lieu. */
    position: positionFacultative,
    description: texteFacultatif(DESCRIPTION_ACTIVITE_MAX),
  })
  .refine(...positionAvecLieu);
export type CreationActivite = z.input<typeof schemaCreationActivite>;

/** Corps de PUT /groupes/:groupeId/activites/:activiteId (T08.3) : mêmes champs et règles qu'à la création. */
export const schemaModificationActivite = schemaCreationActivite;
export type ModificationActivite = CreationActivite;

/** Activité du calendrier vue par un membre du groupe. `creeLe` : instant UTC ISO 8601. */
export interface Activite {
  id: string;
  titre: string;
  /** Jour AAAA-MM-JJ, sans fuseau. */
  date: string;
  /** Heure locale HH:MM, sans fuseau. */
  heure: string;
  lieu: string | null;
  /** Point exact choisi sur la carte ; null : lieu tapé à la main ou absent. */
  position: Position | null;
  description: string | null;
  /** Auteur ; compte supprimé : son pseudo devient « Ancien membre ». */
  auteur: { utilisateurId: string; pseudo: string };
  creeLe: string;
  /** Vrai si le lecteur peut retirer l'activité : il en est l'auteur ou administre le groupe (T08.2). */
  peutSupprimer: boolean;
  /** Vrai si le lecteur peut modifier l'activité : mêmes droits que le retrait (T08.3). */
  peutModifier: boolean;
}

/** Réponse de GET /groupes/:groupeId/activites : dans l'ordre chronologique (jour, puis heure). */
export interface ListeActivites {
  activites: Activite[];
}
