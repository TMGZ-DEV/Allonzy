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

/** Durée minimale d'un créneau, en jours, quand le membre ne la règle pas (T09.3). */
export const DUREE_MIN_CRENEAU_DEFAUT = 2;
/** Durée minimale réglable la plus longue, en jours. */
export const DUREE_MIN_CRENEAU_MAX = 60;
/** Nombre de créneaux renvoyés au plus : les mieux classés. */
export const CRENEAUX_MAX = 10;

/** Paramètres de GET /groupes/:groupeId/disponibilites/creneaux : `dureeMin` en jours (texte d'URL). */
export const schemaDemandeCreneaux = z.strictObject({
  dureeMin: z
    .string()
    .regex(/^\d{1,3}$/, 'Nombre de jours entier')
    .transform(Number)
    .pipe(z.number().int().min(1).max(DUREE_MIN_CRENEAU_MAX))
    .default(DUREE_MIN_CRENEAU_DEFAUT),
});
export type DemandeCreneaux = z.input<typeof schemaDemandeCreneaux>;

/**
 * Créneau : jours consécutifs où les mêmes membres sont tous disponibles, aussi long que possible
 * pour eux (un jour de plus avant ou après, l'un d'eux ne l'est plus).
 */
export interface Creneau {
  /** Premier jour, AAAA-MM-JJ. */
  debut: string;
  /** Dernier jour (inclus), AAAA-MM-JJ. */
  fin: string;
  /** Nombre de jours, bornes incluses. */
  duree: number;
  /** Membres disponibles tout le créneau, par pseudo. */
  membres: { utilisateurId: string; pseudo: string }[];
}

/**
 * Réponse de GET /groupes/:groupeId/disponibilites/creneaux : au plus `CRENEAUX_MAX` créneaux à
 * venir d'au moins `dureeMin` jours, classés par nombre de membres, puis par durée, puis par date.
 */
export interface ListeCreneaux {
  dureeMin: number;
  creneaux: Creneau[];
}

const JOUR_MS = 86_400_000;
const versNumero = (jour: string) => Date.parse(`${jour}T00:00:00Z`) / JOUR_MS;
const versJour = (numero: number) => new Date(numero * JOUR_MS).toISOString().slice(0, 10);

/**
 * Meilleurs créneaux d'un groupe (T09.3), calculés à partir des disponibilités de ses membres.
 * Les jours antérieurs à `aPartirDe` (AAAA-MM-JJ) sont ignorés.
 */
export function meilleursCreneaux(
  disponibilites: Pick<Disponibilite, 'debut' | 'fin' | 'membre'>[],
  dureeMin: number,
  aPartirDe: string,
): Creneau[] {
  const depart = versNumero(aPartirDe);
  const pseudos = new Map<string, string>();
  // Bornes des segments : début d'une disponibilité et lendemain de sa fin.
  const bornes = new Set<number>();
  const plages: { membre: string; debut: number; finExclue: number }[] = [];
  for (const d of disponibilites) {
    const debut = Math.max(versNumero(d.debut), depart);
    const finExclue = versNumero(d.fin) + 1;
    if (debut >= finExclue) continue;
    pseudos.set(d.membre.utilisateurId, d.membre.pseudo);
    plages.push({ membre: d.membre.utilisateurId, debut, finExclue });
    bornes.add(debut).add(finExclue);
  }
  // Segments consécutifs (sans trou, un trou étant un segment vide) où l'ensemble des membres
  // disponibles ne change pas.
  const points = [...bornes].sort((a, b) => a - b);
  const segments = points.slice(0, -1).map((debut, i) => {
    const finExclue = points[i + 1] ?? debut;
    const membres = new Set(
      plages.filter((p) => p.debut <= debut && p.finExclue >= finExclue).map((p) => p.membre),
    );
    return { debut, finExclue, membres };
  });
  const contient = (segment: (typeof segments)[number] | undefined, membres: Set<string>) =>
    segment !== undefined && [...membres].every((m) => segment.membres.has(m));

  // Pour chaque segment de départ, l'intersection des membres rétrécit en avançant : chaque
  // ensemble obtenu, pris aussi loin qu'il tient, est un créneau. Il n'est retenu que si le segment
  // précédent ne le prolonge pas (sinon il est déjà trouvé depuis un départ plus tôt).
  // shortcut: quadratique en nombre de segments, bornés par DISPONIBILITES_MAX_PAR_MEMBRE × membres.
  const creneaux: Creneau[] = [];
  segments.forEach((premier, i) => {
    let communs = new Set(premier.membres);
    let j = i;
    while (communs.size > 0) {
      while (contient(segments[j + 1], communs)) j += 1;
      if (!contient(segments[i - 1], communs)) {
        const fin = segments[j]?.finExclue ?? premier.finExclue;
        const duree = fin - premier.debut;
        if (duree >= dureeMin) {
          creneaux.push({
            debut: versJour(premier.debut),
            fin: versJour(fin - 1),
            duree,
            membres: [...communs]
              .map((utilisateurId) => ({ utilisateurId, pseudo: pseudos.get(utilisateurId) ?? '' }))
              .sort((a, b) => a.pseudo.localeCompare(b.pseudo, 'fr')),
          });
        }
      }
      const suivant = segments[j + 1];
      if (!suivant) break;
      communs = new Set([...communs].filter((m) => suivant.membres.has(m)));
      j += 1;
    }
  });
  return creneaux
    .sort(
      (a, b) =>
        b.membres.length - a.membres.length || b.duree - a.duree || a.debut.localeCompare(b.debut),
    )
    .slice(0, CRENEAUX_MAX);
}
