// Liste commune d'un groupe (T06.3, T06.1) et liste personnelle (T06.4) : contrat entre l'API et
// l'application mobile. Les deux listes partagent la validation des éléments et leur ordre.
import { z } from 'zod';

import { sansCaractereNul } from './formats';

export const LIBELLE_ELEMENT_MAX = 120;
/** Éléments au plus dans une liste : large pour un voyage, borne la taille de la réponse. */
export const ELEMENTS_LISTE_MAX = 300;

/**
 * Corps de POST /groupes/:groupeId/liste/elements et de POST /liste-personnelle/elements : le
 * libellé est obligatoire (T06.1).
 */
export const schemaAjoutElement = z.strictObject({
  libelle: z
    .string('Écris l’élément à ajouter')
    .trim()
    .min(1, 'Écris l’élément à ajouter')
    .max(LIBELLE_ELEMENT_MAX, `${String(LIBELLE_ELEMENT_MAX)} caractères au plus`)
    .refine(sansCaractereNul, 'Caractère non autorisé'),
});
export type AjoutElement = z.input<typeof schemaAjoutElement>;

/**
 * Corps de PATCH /groupes/:groupeId/liste/elements/:elementId et de
 * PATCH /liste-personnelle/elements/:elementId : coche ou décoche (T06.5).
 */
export const schemaCocheElement = z.strictObject({
  fait: z.boolean('Indique si l’élément est fait'),
});
export type CocheElement = z.input<typeof schemaCocheElement>;

/**
 * Élément d'une liste (à acheter, emporter ou faire). `creeLe` : instant UTC ISO 8601.
 * `fait` : coché (T06.5) ; `faitPar` : le membre qui l'a coché, null s'il ne l'est pas
 * (ou si ce compte n'existe plus).
 */
export interface ElementListe {
  id: string;
  libelle: string;
  creeLe: string;
  fait: boolean;
  faitPar: { utilisateurId: string; pseudo: string } | null;
}

/**
 * Ordre d'affichage d'une liste : les éléments à faire d'abord, les éléments cochés en bas
 * (T06.5), chaque groupe du plus ancien au plus récent. Le même que celui de l'API.
 */
export function ordonnerElements<T extends { id: string; creeLe: string; fait: boolean }>(
  elements: readonly T[],
): T[] {
  return [...elements].sort(
    (a, b) =>
      Number(a.fait) - Number(b.fait) ||
      a.creeLe.localeCompare(b.creeLe) ||
      a.id.localeCompare(b.id),
  );
}

/**
 * Réponse de GET /groupes/:groupeId/liste : la liste commune du groupe, la même pour tous ses
 * membres, avec ses éléments dans l'ordre de `ordonnerElements`. `creeLe` : instant UTC ISO 8601.
 */
export interface ListeCommune {
  id: string;
  groupeId: string;
  creeLe: string;
  elements: ElementListe[];
}

/**
 * Élément de la liste personnelle (T06.4) : comme un élément de liste commune, sans `faitPar`
 * (seul son propriétaire peut le cocher). `creeLe` : instant UTC ISO 8601.
 */
export interface ElementPersonnel {
  id: string;
  libelle: string;
  creeLe: string;
  fait: boolean;
}

/**
 * Réponse de GET /liste-personnelle : la liste personnelle de l'utilisateur connecté (T06.4),
 * la même depuis chaque groupe et depuis le profil, visible par lui seul. Éléments dans l'ordre
 * de `ordonnerElements`, au plus `ELEMENTS_LISTE_MAX`.
 */
export interface ListePersonnelle {
  elements: ElementPersonnel[];
}
