import type { UseQueryResult } from '@tanstack/react-query';
import type { ReactNode } from 'react';

import { Chargement, EtatErreur, EtatVide, type EtatVideProps } from '../composants/Etats';
import { messageErreur } from './clientRequetes';

export interface EtatRequeteProps<T> {
  requete: UseQueryResult<T>;
  /** Contenu affiché quand les données sont là. */
  children: (donnees: T) => ReactNode;
  /** Si fourni, état vide affiché quand `estVide(donnees)` est vrai. */
  vide?: EtatVideProps & { estVide: (donnees: T) => boolean };
}

/**
 * Affiche une requête avec les états communs de `Etats.tsx` : chargement au premier
 * chargement, erreur avec « Réessayer », vide, puis le contenu. Pendant un rafraîchissement,
 * les données déjà chargées restent affichées.
 */
export function EtatRequete<T>({ requete, children, vide }: EtatRequeteProps<T>) {
  if (requete.isPending) return <Chargement />;
  // Un rafraîchissement en échec garde les données déjà chargées à l'écran.
  if (requete.isError && requete.data === undefined) {
    return (
      <EtatErreur
        message={messageErreur(requete.error)}
        onReessayer={() => {
          void requete.refetch();
        }}
      />
    );
  }
  if (requete.data === undefined) return <Chargement />;
  if (vide?.estVide(requete.data)) {
    const { estVide: _estVide, ...props } = vide;
    return <EtatVide {...props} />;
  }
  return <>{children(requete.data)}</>;
}
