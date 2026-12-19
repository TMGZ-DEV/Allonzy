import { z } from 'zod';

export const PSEUDO_MIN = 3;
export const PSEUDO_MAX = 30;
export const PRENOM_MAX = 50;
export const BIO_MAX = 160;

/**
 * Lettres latines (accents compris), chiffres, « - » et « _ ». Pas d'autres alphabets :
 * la base compare `lower(pseudo)` à la clé calculée ici, et ces lettres s'y abaissent pareil.
 */
const MOTIF_PSEUDO = /^[A-Za-z0-9À-ÖØ-öø-ÿ_-]+$/u;

/** Pseudo nettoyé (espaces retirés, forme Unicode composée) puis validé. */
export const schemaPseudo = z
  .string()
  .trim()
  .transform((valeur) => valeur.normalize('NFC'))
  .pipe(
    z
      .string()
      .min(PSEUDO_MIN, `Au moins ${String(PSEUDO_MIN)} caractères`)
      .max(PSEUDO_MAX, `${String(PSEUDO_MAX)} caractères au plus`)
      .regex(MOTIF_PSEUDO, 'Lettres, chiffres, « - » et « _ » seulement'),
  );

/** Champ texte facultatif : vide ou espaces seuls deviennent `null`. */
function texteFacultatif(max: number, message: string) {
  return z
    .string()
    .trim()
    .max(max, message)
    .nullish()
    .transform((valeur) =>
      valeur === undefined || valeur === null || valeur === '' ? null : valeur,
    );
}

/** Corps de POST /profil (création du profil après l'inscription). */
export const schemaCreationProfil = z.strictObject({
  pseudo: schemaPseudo,
  prenom: texteFacultatif(PRENOM_MAX, `${String(PRENOM_MAX)} caractères au plus`),
  bio: texteFacultatif(BIO_MAX, `${String(BIO_MAX)} caractères au plus`),
});

export type CreationProfil = z.input<typeof schemaCreationProfil>;

/**
 * Corps de PUT /profil (modification) : mêmes champs et mêmes règles qu'à la création.
 * Le profil est remplacé en entier ; un prénom ou une bio absents ou vides sont effacés.
 */
export const schemaModificationProfil = schemaCreationProfil;

export type ModificationProfil = CreationProfil;

/**
 * Pseudo affiché à la place de celui d'un compte supprimé (T01.2). Il contient une espace,
 * interdite par `schemaPseudo` : personne ne peut le choisir pour se faire passer pour lui.
 */
export const PSEUDO_ANCIEN_MEMBRE = 'Ancien membre';

/** Clé d'unicité du pseudo, sans tenir compte des majuscules. */
export function clePseudo(pseudo: string): string {
  return pseudo.toLowerCase();
}

/**
 * Profil de l'utilisateur connecté (réponse de GET, POST et PUT /profil). Pas de photo :
 * l'avatar affiche les initiales du pseudo (docs/decisions/2026-12-19-avatar-profil.md).
 */
export interface Profil {
  pseudo: string;
  prenom: string | null;
  bio: string | null;
}
