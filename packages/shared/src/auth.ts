import { z } from 'zod';

import { type Profil, schemaCreationProfil } from './profil';

/** Longueur minimale du mot de passe, en caractères. */
export const MOT_DE_PASSE_MIN = 10;
/** bcrypt ignore tout ce qui dépasse 72 octets : on refuse plutôt que tronquer en silence. */
export const MOT_DE_PASSE_MAX_OCTETS = 72;

/** Taille en UTF-8 (TextEncoder n'est pas typé dans ce paquet partagé). */
function octetsUtf8(valeur: string): number {
  let total = 0;
  for (const caractere of valeur) {
    const code = caractere.codePointAt(0) ?? 0;
    total += code < 0x80 ? 1 : code < 0x800 ? 2 : code < 0x10000 ? 3 : 4;
  }
  return total;
}

/** E-mail nettoyé (espaces retirés, minuscules) puis validé ; la base l'exige en minuscules. */
export const schemaEmail = z
  .string()
  .trim()
  .toLowerCase()
  .pipe(z.email('Adresse e-mail invalide').max(254, 'Adresse e-mail trop longue'));

export const schemaMotDePasse = z
  .string()
  .min(MOT_DE_PASSE_MIN, `Au moins ${String(MOT_DE_PASSE_MIN)} caractères`)
  .refine((valeur) => octetsUtf8(valeur) <= MOT_DE_PASSE_MAX_OCTETS, 'Mot de passe trop long');

/** Corps de POST /auth/inscription. */
export const schemaInscription = z.strictObject({
  email: schemaEmail,
  motDePasse: schemaMotDePasse,
});

/** Corps de POST /auth/connexion : pas de règle de longueur, pour ne rien apprendre à un attaquant. */
export const schemaConnexion = z.strictObject({
  email: schemaEmail,
  motDePasse: z.string().min(1, 'Mot de passe requis').max(200),
});

/** Corps de POST /auth/rafraichir (la déconnexion : `schemaDeconnexion`). */
export const schemaJetonRafraichissement = z.strictObject({
  jetonRafraichissement: z.string().min(1).max(200),
});

/** Corps de POST /auth/google : jeton d'identité (JWT) rendu par Google au téléphone. */
export const schemaConnexionGoogle = z.strictObject({
  jetonIdentite: z.string().min(1).max(4096),
});

/**
 * Corps de POST /auth/apple : jeton d'identité rendu par Apple et prénom, qu'Apple ne transmet
 * qu'à la première autorisation (gardé seulement à la création du compte).
 */
export const schemaConnexionApple = z.strictObject({
  jetonIdentite: z.string().min(1).max(4096),
  prenom: schemaCreationProfil.shape.prenom,
});

/** Jeton d'un lien envoyé par e-mail (T15.6) : 32 octets aléatoires en base64url. */
export const schemaJetonEmail = z.string().regex(/^[A-Za-z0-9_-]{43}$/, 'Lien invalide');

/** Corps de POST /auth/verifier-email : le mot de passe du compte prouve qui confirme l'adresse. */
export const schemaVerificationEmail = z.strictObject({
  jeton: schemaJetonEmail,
  motDePasse: z.string().min(1, 'Mot de passe requis').max(200),
});

/** Corps de POST /auth/mot-de-passe-oublie. */
export const schemaMotDePasseOublie = z.strictObject({ email: schemaEmail });

/** Nouveau mot de passe choisi depuis le lien reçu par e-mail. */
export const schemaReinitialisation = z.strictObject({
  jeton: schemaJetonEmail,
  motDePasse: schemaMotDePasse,
});

export type Inscription = z.infer<typeof schemaInscription>;
export type Connexion = z.infer<typeof schemaConnexion>;
export type ConnexionGoogle = z.infer<typeof schemaConnexionGoogle>;
export type ConnexionApple = z.input<typeof schemaConnexionApple>;
export type MotDePasseOublie = z.infer<typeof schemaMotDePasseOublie>;
export type Reinitialisation = z.infer<typeof schemaReinitialisation>;
export type CorpsJetonRafraichissement = z.infer<typeof schemaJetonRafraichissement>;

/** Réponse de la connexion et du renouvellement. */
export interface JetonsSession {
  jetonAcces: string;
  jetonRafraichissement: string;
  /** Durée de validité du jeton d'accès, en secondes. */
  expireDans: number;
}

/** Réponse de GET /auth/moi. */
export interface UtilisateurConnecte extends Profil {
  id: string;
  email: string;
  /** Faux juste après l'inscription : le pseudo est provisoire tant que le profil n'est pas créé. */
  profilCree: boolean;
  /**
   * Vrai si l'utilisateur a accepté la version en vigueur des conditions d'utilisation (T15.8) :
   * faux juste après la création du compte et quand les conditions changent.
   */
  conditionsAcceptees: boolean;
}
