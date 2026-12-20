import type { CritereTriGalerie, TriGalerie } from '@allonzy/shared';
import { useSyncExternalStore } from 'react';

/**
 * Tri choisi dans la galerie (T07.7), gardé en mémoire pour la session : le même dans tous les
 * groupes, jusqu'à la déconnexion ou la fermeture de l'app.
 */
export const TRI_GALERIE_PAR_DEFAUT: TriGalerie = { tri: 'date', ordre: 'desc' };

/** Ordre naturel de chaque critère : les plus récentes d'abord, les auteurs de A à Z. */
export const ORDRE_NATUREL: Record<CritereTriGalerie, TriGalerie['ordre']> = {
  date: 'desc',
  auteur: 'asc',
};

let valeur = TRI_GALERIE_PAR_DEFAUT;
const abonnes = new Set<() => void>();

function abonner(rappel: () => void) {
  abonnes.add(rappel);
  return () => {
    abonnes.delete(rappel);
  };
}

export function choisirTriGalerie(tri: TriGalerie): void {
  valeur = tri;
  abonnes.forEach((rappel) => {
    rappel();
  });
}

/** Revient au tri par défaut (déconnexion, session perdue, suppression du compte). */
export function oublierTriGalerie(): void {
  choisirTriGalerie(TRI_GALERIE_PAR_DEFAUT);
}

/** Tri choisi en ce moment. */
export function triGalerie(): TriGalerie {
  return valeur;
}

export function useTriGalerie(): TriGalerie {
  return useSyncExternalStore(abonner, triGalerie);
}
