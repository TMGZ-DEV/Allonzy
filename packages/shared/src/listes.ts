// Liste commune d'un groupe (T06.3, T06.1) : contrat entre l'API et l'application mobile.
import { z } from 'zod';

import { sansCaractereNul } from './formats';

export const LIBELLE_ELEMENT_MAX = 120;
/** Éléments au plus dans une liste : large pour un voyage, borne la taille de la réponse. */
export const ELEMENTS_LISTE_MAX = 300;

/** Corps de POST /groupes/:groupeId/liste/elements : le libellé est obligatoire (T06.1). */
export const schemaAjoutElement = z.strictObject({
  libelle: z
    .string('Écris l’élément à ajouter')
    .trim()
    .min(1, 'Écris l’élément à ajouter')
    .max(LIBELLE_ELEMENT_MAX, `${String(LIBELLE_ELEMENT_MAX)} caractères au plus`)
    .refine(sansCaractereNul, 'Caractère non autorisé'),
});
export type AjoutElement = z.input<typeof schemaAjoutElement>;

/** Élément d'une liste (à acheter, emporter ou faire). `creeLe` : instant UTC ISO 8601. */
export interface ElementListe {
  id: string;
  libelle: string;
  creeLe: string;
}

/**
 * Réponse de GET /groupes/:groupeId/liste : la liste commune du groupe, la même pour tous ses
 * membres, avec ses éléments du plus ancien au plus récent. `creeLe` : instant UTC ISO 8601.
 */
export interface ListeCommune {
  id: string;
  groupeId: string;
  creeLe: string;
  elements: ElementListe[];
}
