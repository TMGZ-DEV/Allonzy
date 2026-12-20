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
 * Centres d'intérêts proposés (T01.3), dans l'ordre d'affichage : une liste fixe, sans saisie
 * libre (docs/decisions/2026-12-20-centres-interet.md). La base garde la clé, jamais le libellé.
 */
export const CENTRES_INTERET = [
  { cle: 'culture', libelle: 'Culture' },
  { cle: 'histoire', libelle: 'Histoire' },
  { cle: 'gastronomie', libelle: 'Gastronomie' },
  { cle: 'nature', libelle: 'Nature' },
  { cle: 'randonnee', libelle: 'Randonnée' },
  { cle: 'plage', libelle: 'Plage' },
  { cle: 'sport', libelle: 'Sport' },
  { cle: 'fete', libelle: 'Fête' },
  { cle: 'musique', libelle: 'Musique' },
  { cle: 'shopping', libelle: 'Shopping' },
  { cle: 'photographie', libelle: 'Photographie' },
  { cle: 'detente', libelle: 'Détente' },
] as const;

export type CentreInteret = (typeof CENTRES_INTERET)[number]['cle'];

const CLES_CENTRES_INTERET = CENTRES_INTERET.map(({ cle }) => cle) as [
  CentreInteret,
  ...CentreInteret[],
];

/**
 * Clés connues, dans l'ordre de la liste : une clé retirée de `CENTRES_INTERET` par une version
 * plus récente disparaît des lignes déjà enregistrées.
 */
export function centresConnus(valeurs: readonly string[]): CentreInteret[] {
  return CLES_CENTRES_INTERET.filter((cle) => valeurs.includes(cle));
}

/**
 * Corps de PUT /profil/centres-interet : la sélection complète, qui remplace la précédente.
 * Liste vide permise ; doublons retirés et ordre de `CENTRES_INTERET` rétabli.
 */
export const schemaCentresInteret = z.strictObject({
  centresInteret: z
    .array(z.enum(CLES_CENTRES_INTERET, 'Centre d’intérêt inconnu'))
    .max(CENTRES_INTERET.length * 2, 'Trop de centres d’intérêts')
    .transform(centresConnus),
});

export type ModificationCentresInteret = z.input<typeof schemaCentresInteret>;

/**
 * Profil de l'utilisateur connecté (réponse de GET, POST et PUT /profil). Pas de photo :
 * l'avatar affiche les initiales du pseudo (docs/decisions/2026-12-19-avatar-profil.md).
 */
export interface Profil {
  pseudo: string;
  prenom: string | null;
  bio: string | null;
  /** Centres d'intérêts choisis (T01.3), dans l'ordre de `CENTRES_INTERET` ; vide par défaut. */
  centresInteret: CentreInteret[];
  /**
   * Nombre de pays distincts (code ISO) des voyages terminés (T01.4) : groupes dont la date de
   * fin est passée et que l'utilisateur n'a pas quittés avant la fin. Calculé à chaque lecture.
   */
  paysVisites: number;
  /**
   * Nombre de voyages terminés (T01.5) : mêmes groupes que `paysVisites`, comptés un par un.
   * Calculé à chaque lecture.
   */
  voyages: number;
}
