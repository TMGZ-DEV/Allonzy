// Accueil d'un groupe : contrat entre l'API et l'application mobile.
import { z } from 'zod';

import { sansCaractereNul } from './formats';

/** Longueur maximale du mot manuscrit du groupe : il tient à côté du titre. */
export const MOT_GROUPE_MAX = 20;

/** Corps de PUT /groupes/:groupeId/mot : le nouveau mot ; vide, le mot par défaut revient. */
export const schemaMotGroupe = z.strictObject({
  mot: z
    .string('Écris un mot')
    .trim()
    .max(MOT_GROUPE_MAX, `${String(MOT_GROUPE_MAX)} caractères au plus`)
    .refine(sansCaractereNul, 'Caractère non autorisé'),
});
export type MotGroupe = z.input<typeof schemaMotGroupe>;

/** Corps de PUT /groupes/:groupeId/vu : ce que l'utilisateur connecté vient de regarder. */
export const schemaVuGroupe = z.strictObject({ quoi: z.enum(['messages', 'photos']) });
export type VuGroupe = z.infer<typeof schemaVuGroupe>;

/** Réponse de GET /groupes/:groupeId/accueil, propre à l'utilisateur connecté. */
export interface AccueilGroupe {
  /** Mot choisi par le groupe ; null : l'app affiche le mot par défaut. */
  mot: string | null;
  /** Messages des autres membres arrivés depuis la dernière lecture. */
  messagesNonLus: number;
  /** Photos de la galerie, toutes confondues. */
  photos: number;
  /** Photos des autres membres ajoutées depuis la dernière visite de la galerie. */
  nouvellesPhotos: number;
}
