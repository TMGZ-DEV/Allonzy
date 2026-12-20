// Disponibilités des membres d'un groupe (T09.1) : contrat entre l'API et l'application mobile.
import { z } from 'zod';

import { schemaJour } from './formats';

/** Disponibilités qu'un membre peut garder dans un groupe : large pour un usage normal, borne un script. */
export const DISPONIBILITES_MAX_PAR_MEMBRE = 100;

// Années bornées : une année 0000 serait refusée par PostgreSQL (erreur 500 au lieu de 400).
const jourBorne = schemaJour.refine(
  (jour) => jour >= '2000-01-01' && jour <= '2100-12-31',
  'Date entre 2000 et 2100',
);

/**
 * Corps de POST /groupes/:groupeId/disponibilites : un jour (début = fin) ou une plage de jours
 * consécutifs, sans heure (AAAA-MM-JJ). La fin ne peut pas précéder le début.
 */
export const schemaAjoutDisponibilite = z
  .strictObject({ debut: jourBorne, fin: jourBorne })
  // Jours au format AAAA-MM-JJ : l'ordre alphabétique est l'ordre chronologique.
  .refine((d) => d.fin >= d.debut, {
    path: ['fin'],
    message: 'La fin doit être le même jour que le début ou après',
  });
export type AjoutDisponibilite = z.input<typeof schemaAjoutDisponibilite>;

/** Disponibilité d'un membre, vue par un membre du groupe. `creeLe` : instant UTC ISO 8601. */
export interface Disponibilite {
  id: string;
  /** Premier jour disponible, AAAA-MM-JJ. */
  debut: string;
  /** Dernier jour disponible (inclus), AAAA-MM-JJ ; égal à `debut` pour un seul jour. */
  fin: string;
  membre: { utilisateurId: string; pseudo: string };
  creeLe: string;
}

/**
 * Réponse de GET /groupes/:groupeId/disponibilites : celles des membres actifs, dans l'ordre
 * chronologique (début, puis fin).
 */
export interface ListeDisponibilites {
  disponibilites: Disponibilite[];
}
