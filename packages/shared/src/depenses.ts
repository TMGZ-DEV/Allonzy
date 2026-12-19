import { z } from 'zod';

import { schemaIdentifiant, schemaJour } from './formats';

export const TITRE_DEPENSE_MAX = 60;
/** Montant maximal d'une dépense, en centimes (999 999,99) : bien sous la limite d'un Int. */
export const MONTANT_MAX_CENTIMES = 99_999_999;
/** Participants au plus : borne la taille de la requête (un groupe en compte bien moins). */
export const PARTICIPANTS_MAX = 100;

/**
 * Montant saisi par l'utilisateur (« 12 », « 12,5 », « 12.50 ») converti en centimes entiers,
 * sans passer par un nombre décimal. Null si la saisie n'est pas un montant à 2 décimales au plus.
 */
export function centimesDepuisSaisie(saisie: string): number | null {
  const correspondance = /^(\d{1,9})(?:[.,](\d{1,2}))?$/.exec(saisie.trim().replace(/\s/g, ''));
  if (!correspondance) return null;
  const [, entiers = '', decimales = ''] = correspondance;
  return Number(entiers) * 100 + Number(decimales.padEnd(2, '0'));
}

/** Montant en centimes affiché à la française, ex. 1250 et « EUR » → « 12,50 € ». */
export function formaterMontant(centimes: number, devise: string): string {
  return new Intl.NumberFormat('fr-FR', { style: 'currency', currency: devise }).format(
    centimes / 100,
  );
}

/**
 * Parts égales d'un montant entre participants, en centimes. Les centimes en trop vont un par
 * un aux premiers participants dans l'ordre donné : la somme des parts vaut toujours le montant.
 */
export function partsEgales(montantCentimes: number, participants: number): number[] {
  const base = Math.floor(montantCentimes / participants);
  const reste = montantCentimes - base * participants;
  return Array.from({ length: participants }, (_, i) => base + (i < reste ? 1 : 0));
}

/**
 * Corps de POST /groupes/:groupeId/depenses. Le montant est en centimes, dans la devise du
 * groupe (le client n'en envoie pas). Date du jour par défaut (jour UTC du serveur).
 */
export const schemaCreationDepense = z.strictObject({
  titre: z
    .string()
    .trim()
    .min(1, 'Donne un titre à la dépense')
    .max(TITRE_DEPENSE_MAX, `${String(TITRE_DEPENSE_MAX)} caractères au plus`),
  montantCentimes: z
    .number('Indique un montant')
    .int('2 décimales au plus')
    .positive('Le montant doit être supérieur à zéro')
    .max(MONTANT_MAX_CENTIMES, 'Montant trop élevé'),
  payeurId: schemaIdentifiant,
  participantIds: z
    .array(schemaIdentifiant)
    .min(1, 'Coche au moins un participant')
    .max(PARTICIPANTS_MAX)
    .refine((ids) => new Set(ids).size === ids.length, 'Participant en double'),
  // Années bornées : une année 0000 serait refusée par PostgreSQL (erreur 500 au lieu de 400).
  date: schemaJour
    .refine((jour) => jour >= '2000-01-01' && jour <= '2100-12-31', 'Date entre 2000 et 2100')
    .optional(),
});
export type CreationDepense = z.input<typeof schemaCreationDepense>;

/** Part d'un participant dans une dépense. */
export interface PartDepense {
  utilisateurId: string;
  pseudo: string;
  partCentimes: number;
}

/** Dépense vue par un membre du groupe. Date au format AAAA-MM-JJ. */
export interface Depense {
  id: string;
  titre: string;
  montantCentimes: number;
  devise: string;
  date: string;
  payeur: { utilisateurId: string; pseudo: string };
  participants: PartDepense[];
}

/** Réponse de GET /groupes/:groupeId/depenses : la plus récente d'abord. */
export interface ListeDepenses {
  /** Devise du groupe, celle de toutes ses dépenses. */
  devise: string;
  depenses: Depense[];
}
