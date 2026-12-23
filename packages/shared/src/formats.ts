import { z } from 'zod';

/**
 * Formats de base communs à l'API et au mobile (docs/decisions : montants en
 * centimes, dates en UTC, schéma initial). Les mêmes règles sont garanties en
 * base par les contraintes de la migration initiale.
 */

/** Code devise ISO 4217 en majuscules, ex. « EUR ». */
export const schemaDevise = z.string().regex(/^[A-Z]{3}$/, 'Devise ISO 4217 attendue (ex. EUR)');

/** Code pays ISO 3166-1 alpha-2 en majuscules, ex. « JP ». */
export const schemaCodePays = z
  .string()
  .regex(/^[A-Z]{2}$/, 'Code pays ISO 3166-1 alpha-2 attendu (ex. FR)');

/** Montant en centimes entiers (1250 pour 12,50), jamais un décimal ; `int()` borne aux entiers sûrs. */
export const schemaMontantCentimes = z.number().int();

/** Jour sans heure ni fuseau, au format AAAA-MM-JJ. */
export const schemaJour = z.iso.date();

/** Instant en UTC au format ISO 8601 terminé par « Z ». */
export const schemaInstantUtc = z.iso.datetime();

/** Identifiant de ressource (UUID, comme les clés primaires de la base). */
export const schemaIdentifiant = z.uuid('Identifiant invalide');

/** Refuse le caractère nul, que PostgreSQL n'accepte pas dans un texte : 400 plutôt que 500. */
export const sansCaractereNul = (texte: string) => !texte.includes('\u0000');

/** Texte d'une seule ligne : ni retour à la ligne, ni caractère de contrôle ou de sens d'écriture. */
export const surUneLigne = (texte: string) => !/[\p{Cc}\u2028-\u202E\u2066-\u2069]/u.test(texte);
