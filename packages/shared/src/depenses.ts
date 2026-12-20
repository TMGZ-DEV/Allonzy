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

/** Solde signé à la française, le signe toujours écrit : 4250 → « +42,50 € », 0 → « 0,00 € ». */
export function formaterSolde(centimes: number, devise: string): string {
  return new Intl.NumberFormat('fr-FR', {
    style: 'currency',
    currency: devise,
    signDisplay: 'exceptZero',
  }).format(centimes / 100);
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

/**
 * Corps de PUT /groupes/:groupeId/depenses/:depenseId : la dépense entière, comme à la
 * création. Sans date, la dépense garde la sienne. La devise reste celle de la dépense.
 */
export const schemaModificationDepense = schemaCreationDepense;
export type ModificationDepense = CreationDepense;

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
  /** L'utilisateur connecté peut la modifier ou la supprimer : il l'a saisie, ou il est administrateur. */
  peutModifier: boolean;
}

/** Réponse de GET /groupes/:groupeId/depenses : la plus récente d'abord. */
export interface ListeDepenses {
  /** Devise du groupe, celle de toutes ses dépenses. */
  devise: string;
  /** Coût total du voyage : somme de toutes les dépenses du groupe, en centimes. */
  totalCentimes: number;
  depenses: Depense[];
}

/** Ce qu'une dépense apporte aux soldes : le payeur avance le montant, chacun doit sa part. */
export interface MouvementDepense {
  payeurId: string;
  montantCentimes: number;
  parts: { utilisateurId: string; partCentimes: number }[];
}

/**
 * Solde de chaque personne en centimes : ce qu'elle a payé moins ce qu'elle doit. Positif, elle
 * doit recevoir ; négatif, elle doit rembourser. Les parts somment au montant de chaque dépense
 * (voir `partsEgales`), donc la somme des soldes vaut exactement zéro. Chaque personne de
 * `personnes` a un solde, même nul.
 */
export function calculerSoldes(
  personnes: readonly string[],
  depenses: readonly MouvementDepense[],
): Map<string, number> {
  const soldes = new Map<string, number>(personnes.map((id) => [id, 0]));
  const ajouter = (id: string, centimes: number) => {
    soldes.set(id, (soldes.get(id) ?? 0) + centimes);
  };
  for (const depense of depenses) {
    ajouter(depense.payeurId, depense.montantCentimes);
    for (const part of depense.parts) ajouter(part.utilisateurId, -part.partCentimes);
  }
  return soldes;
}

/** Solde d'un membre du groupe, actuel ou parti. */
export interface SoldeMembre {
  utilisateurId: string;
  pseudo: string;
  /** Positif : doit recevoir ; négatif : doit rembourser. */
  soldeCentimes: number;
  /** Le membre a quitté le groupe (ou en a été retiré) : il garde son solde. */
  parti: boolean;
}

/** Réponse de GET /groupes/:groupeId/soldes : membres dans l'ordre d'arrivée dans le groupe. */
export interface ListeSoldes {
  devise: string;
  soldes: SoldeMembre[];
}

/** Virement à faire pour solder les comptes : `de` doit `montantCentimes` à `a`. */
export interface Virement<T> {
  de: T;
  a: T;
  montantCentimes: number;
}

/**
 * Virements qui soldent les comptes, au plus un de moins que le nombre de personnes à solde non
 * nul : à chaque tour, le plus gros débiteur rembourse le plus gros créancier, du montant le plus
 * petit des deux, ce qui solde au moins l'un d'eux. À égalité, l'ordre de `soldes` départage.
 * La somme des virements reçus (moins ceux faits) par chacun égale exactement son solde, si les
 * soldes somment à zéro (voir `calculerSoldes`).
 */
export function calculerVirements<T extends { soldeCentimes: number }>(
  soldes: readonly T[],
): Virement<T>[] {
  const restes = soldes.map((personne) => ({ personne, reste: personne.soldeCentimes }));
  const plusGros = (signe: 1 | -1) =>
    restes.reduce<(typeof restes)[number] | undefined>(
      (meilleur, r) => (signe * r.reste > (meilleur ? signe * meilleur.reste : 0) ? r : meilleur),
      undefined,
    );
  const virements: Virement<T>[] = [];
  for (;;) {
    const creancier = plusGros(1);
    const debiteur = plusGros(-1);
    if (!creancier || !debiteur) return virements;
    const montantCentimes = Math.min(creancier.reste, -debiteur.reste);
    virements.push({ de: debiteur.personne, a: creancier.personne, montantCentimes });
    creancier.reste -= montantCentimes;
    debiteur.reste += montantCentimes;
  }
}

/** Membre qui fait ou reçoit un remboursement, actuel ou parti. */
export type MembreRemboursement = Omit<SoldeMembre, 'soldeCentimes'>;

/**
 * Réponse de GET /groupes/:groupeId/remboursements : les virements qui soldent les comptes, dans
 * l'ordre du calcul (`calculerVirements`). Vide quand tous les soldes sont à zéro.
 */
export interface ListeRemboursements {
  devise: string;
  remboursements: Virement<MembreRemboursement>[];
}

/**
 * Corps de POST /groupes/:groupeId/remboursements (T04.7) : `deId` a remboursé `montantCentimes`
 * à `aId`, dans la devise du groupe. Seuls `deId` ou `aId` peuvent le marquer ; le montant ne
 * dépasse ni ce que `deId` doit ni ce que `aId` doit recevoir.
 */
export const schemaRemboursement = z
  .strictObject({
    deId: schemaIdentifiant,
    aId: schemaIdentifiant,
    montantCentimes: z
      .number('Indique un montant')
      .int('2 décimales au plus')
      .positive('Le montant doit être supérieur à zéro')
      .max(MONTANT_MAX_CENTIMES, 'Montant trop élevé'),
  })
  .refine((r) => r.deId !== r.aId, {
    message: 'On ne se rembourse pas soi-même',
    path: ['aId'],
  });
export type NouveauRemboursement = z.input<typeof schemaRemboursement>;

/** Remboursement enregistré, réponse de POST /groupes/:groupeId/remboursements. */
export interface RemboursementEffectue {
  id: string;
  de: { utilisateurId: string; pseudo: string };
  a: { utilisateurId: string; pseudo: string };
  montantCentimes: number;
  devise: string;
}
