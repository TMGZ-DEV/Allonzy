import type { MembreGroupe } from '@allonzy/shared';
import { useCallback, useMemo } from 'react';

import type { MembreAvatar } from './composants';
import { useMembres, useMoi } from './donnees';
import { type CouleurMembre, couleursMembres } from './theme';

/** Rang de repli d'un membre parti : tiré de son identifiant, donc toujours le même. */
function rangRepli(utilisateurId: string): number {
  return Array.from(utilisateurId).reduce((somme, c) => somme + (c.codePointAt(0) ?? 0), 0);
}

const couleurDuRang = (rang: number): CouleurMembre =>
  couleursMembres[rang % couleursMembres.length] ?? 'jaune';

/** Membres du groupe, l'utilisateur connecté en dernier, comme partout sur la maquette. */
export function moiEnDernier<T extends { utilisateurId: string }>(
  liste: readonly T[],
  moiId: string | undefined,
): T[] {
  return [
    ...liste.filter((m) => m.utilisateurId !== moiId),
    ...liste.filter((m) => m.utilisateurId === moiId),
  ];
}

/**
 * Nom et couleur d'avatar de chaque personne d'un groupe. Les couleurs suivent l'ordre de la
 * liste des membres : une personne garde la sienne d'un écran à l'autre. L'utilisateur connecté
 * s'appelle « Toi ».
 */
export function useAvatars(groupeId: string) {
  const membres = useMembres(groupeId).data;
  const moiId = useMoi().data?.id;
  const rangs = useMemo(
    () =>
      new Map(
        (membres ?? [])
          .filter((m) => m.utilisateurId !== moiId)
          .map((m, rang) => [m.utilisateurId, rang]),
      ),
    [membres, moiId],
  );
  return useCallback(
    ({ utilisateurId, pseudo }: Pick<MembreGroupe, 'utilisateurId' | 'pseudo'>): MembreAvatar => {
      const moi = utilisateurId === moiId;
      return {
        nom: moi ? 'Toi' : pseudo,
        couleur: couleurDuRang(rangs.get(utilisateurId) ?? rangRepli(utilisateurId)),
        moi,
      };
    },
    [rangs, moiId],
  );
}
