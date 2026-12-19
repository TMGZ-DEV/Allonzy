import { z } from 'zod';

import { schemaIdentifiant, schemaJour } from './formats';
import { PAYS } from './pays';
import { schemaPseudo } from './profil';

export const NOM_GROUPE_MIN = 3;
export const NOM_GROUPE_MAX = 50;
export const VILLE_MAX = 100;

/** Devise proposée par défaut à la création d'un groupe. */
export const DEVISE_PAR_DEFAUT = 'EUR';

/**
 * Devises proposées à la création, toutes à 2 décimales (les montants sont en centimes).
 * Voir docs/decisions/2026-12-19-creation-groupe.md.
 */
export const DEVISES = [
  'EUR',
  'USD',
  'GBP',
  'CHF',
  'CAD',
  'AUD',
  'NZD',
  'SEK',
  'NOK',
  'DKK',
  'PLN',
  'CZK',
  'MAD',
  'THB',
  'MXN',
  'BRL',
] as const;
export type Devise = (typeof DEVISES)[number];

const CODES_PAYS = new Set<string>(PAYS.map((pays) => pays.code));

/** Nom français d'un pays à partir de son code ISO 3166-1 alpha-2, ou le code s'il est inconnu. */
export function nomPays(code: string): string {
  return PAYS.find((pays) => pays.code === code)?.nom ?? code;
}

/** Corps de POST /groupes : la devise est fixée ici et ne change plus ensuite. */
export const schemaCreationGroupe = z
  .strictObject({
    nom: z
      .string()
      .trim()
      .min(NOM_GROUPE_MIN, `Au moins ${String(NOM_GROUPE_MIN)} caractères`)
      .max(NOM_GROUPE_MAX, `${String(NOM_GROUPE_MAX)} caractères au plus`),
    paysCode: z.string().refine((code) => CODES_PAYS.has(code), 'Choisis un pays dans la liste'),
    ville: z
      .string()
      .trim()
      .max(VILLE_MAX, `${String(VILLE_MAX)} caractères au plus`)
      .nullish()
      .transform((valeur) =>
        valeur === undefined || valeur === null || valeur === '' ? null : valeur,
      ),
    dateDebut: schemaJour,
    dateFin: schemaJour,
    devise: z.enum(DEVISES, 'Choisis une devise dans la liste').default(DEVISE_PAR_DEFAUT),
  })
  // Jours au format AAAA-MM-JJ : l'ordre alphabétique est l'ordre chronologique.
  .refine((groupe) => groupe.dateFin >= groupe.dateDebut, {
    path: ['dateFin'],
    message: 'La fin doit être le même jour que le début ou après',
  });

export type CreationGroupe = z.input<typeof schemaCreationGroupe>;

/** Groupe vu par un de ses membres (réponse de POST /groupes). Dates au format AAAA-MM-JJ. */
export interface Groupe {
  id: string;
  nom: string;
  paysCode: string;
  ville: string | null;
  dateDebut: string;
  dateFin: string;
  devise: string;
  /** Rôle de l'utilisateur connecté dans ce groupe. */
  role: 'ADMIN' | 'MEMBRE';
}

/** Corps de POST /groupes/:groupeId/membres : l'administrateur ajoute un compte par son pseudo. */
export const schemaAjoutMembre = z.strictObject({ pseudo: schemaPseudo });
export type AjoutMembre = z.input<typeof schemaAjoutMembre>;

/** Corps de POST /groupes/:groupeId/admin : l'administrateur donne son rôle à un membre actif (T02.7). */
export const schemaTransfertAdmin = z.strictObject({ utilisateurId: schemaIdentifiant });
export type TransfertAdmin = z.input<typeof schemaTransfertAdmin>;

/** Réponse de POST /groupes/:groupeId/membres : le membre ajouté. */
export interface MembreAjoute {
  utilisateurId: string;
  pseudo: string;
}

/**
 * Membre actif d'un groupe (réponse de GET /groupes/:groupeId/membres). Pas de photo tant que
 * les photos de profil n'existent pas : l'app affiche un avatar à initiales.
 */
export interface MembreGroupe {
  utilisateurId: string;
  pseudo: string;
  role: 'ADMIN' | 'MEMBRE';
}

/** « Mes groupes » en deux parties : à venir et en cours d'abord, terminés ensuite. */
export interface GroupesClasses {
  /** Date de fin aujourd'hui ou plus tard, le plus proche d'abord. */
  aVenirEtEnCours: Groupe[];
  /** Date de fin passée, le plus récent d'abord. */
  termines: Groupe[];
}

/**
 * Classe les groupes selon `aujourdhui` (AAAA-MM-JJ, jour local de l'appareil) : un voyage
 * reste « en cours » jusqu'à la fin de son dernier jour.
 */
export function classerGroupes(groupes: readonly Groupe[], aujourdhui: string): GroupesClasses {
  // Les jours AAAA-MM-JJ se comparent comme des chaînes.
  const parDebut = [...groupes].sort((a, b) => a.dateDebut.localeCompare(b.dateDebut));
  return {
    aVenirEtEnCours: parDebut.filter((g) => g.dateFin >= aujourdhui),
    termines: parDebut
      .filter((g) => g.dateFin < aujourdhui)
      .sort((a, b) => b.dateFin.localeCompare(a.dateFin)),
  };
}
