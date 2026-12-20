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
 *
 * Les plages de chaque membre sont d'abord fusionnées (chevauchements et jours qui se touchent).
 * Un créneau commence forcément au début d'une plage fusionnée : pour chaque tel jour J, chaque
 * membre disponible ce jour-là l'est jusqu'à la fin de sa plage ; en retirant les membres qui
 * s'arrêtent le plus tôt, on obtient les créneaux qui commencent en J, du plus peuplé au plus long.
 * Un créneau n'est gardé que si l'un de ses membres commence en J (sinon il commencerait plus tôt).
 * Coût : O(débuts × membres × log membres).
 */
export function meilleursCreneaux(
  disponibilites: Pick<Disponibilite, 'debut' | 'fin' | 'membre'>[],
  dureeMin: number,
  aPartirDe: string,
): Creneau[] {
  const depart = versNumero(aPartirDe);
  const membres = new Map<
    string,
    { pseudo: string; plages: { debut: number; finExclue: number }[] }
  >();
  for (const d of disponibilites) {
    const debut = Math.max(versNumero(d.debut), depart);
    const finExclue = versNumero(d.fin) + 1;
    if (debut >= finExclue) continue;
    const membre = membres.get(d.membre.utilisateurId) ?? { pseudo: d.membre.pseudo, plages: [] };
    membre.plages.push({ debut, finExclue });
    membres.set(d.membre.utilisateurId, membre);
  }
  // Plages fusionnées de chaque membre, triées, sans chevauchement ni contact.
  const fusionnees = [...membres].map(([utilisateurId, { pseudo, plages }]) => {
    const triees = plages.sort((a, b) => a.debut - b.debut);
    const resultat: { debut: number; finExclue: number }[] = [];
    for (const p of triees) {
      const derniere = resultat.at(-1);
      if (derniere && p.debut <= derniere.finExclue) {
        derniere.finExclue = Math.max(derniere.finExclue, p.finExclue);
      } else resultat.push({ ...p });
    }
    return { membre: { utilisateurId, pseudo }, plages: resultat, curseur: 0 };
  });
  const debuts = [...new Set(fusionnees.flatMap((f) => f.plages.map((p) => p.debut)))].sort(
    (a, b) => a - b,
  );

  const creneaux: Creneau[] = [];
  for (const jour of debuts) {
    // Membres disponibles ce jour-là, avec le début et la fin de leur plage.
    const presents: { membre: Creneau['membres'][number]; debut: number; finExclue: number }[] = [];
    for (const f of fusionnees) {
      // Les jours sont parcourus dans l'ordre : le curseur de chaque membre ne fait qu'avancer.
      while ((f.plages[f.curseur]?.finExclue ?? Infinity) <= jour) f.curseur += 1;
      const plage = f.plages[f.curseur];
      if (plage && plage.debut <= jour) presents.push({ membre: f.membre, ...plage });
    }
    presents.sort((a, b) => b.finExclue - a.finExclue);
    let commenceIci = false;
    presents.forEach((p, i) => {
      commenceIci ||= p.debut === jour;
      // Créneau des i + 1 membres qui tiennent le plus longtemps, s'il s'arrête ici.
      if (presents[i + 1]?.finExclue === p.finExclue) return;
      const duree = p.finExclue - jour;
      if (!commenceIci || duree < dureeMin) return;
      creneaux.push({
        debut: versJour(jour),
        fin: versJour(p.finExclue - 1),
        duree,
        membres: presents
          .slice(0, i + 1)
          .map((q) => q.membre)
          .sort((a, b) => a.pseudo.localeCompare(b.pseudo, 'fr')),
      });
    });
  }
  return creneaux
    .sort(
      (a, b) =>
        b.membres.length - a.membres.length || b.duree - a.duree || a.debut.localeCompare(b.debut),
    )
    .slice(0, CRENEAUX_MAX);
}
