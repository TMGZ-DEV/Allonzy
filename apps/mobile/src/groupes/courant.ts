import { createContext, useContext } from 'react';

const GroupeCourant = createContext<string | undefined>(undefined);

/** Donne aux onglets l'identifiant du groupe ouvert. */
export const FournisseurGroupe = GroupeCourant.Provider;

/**
 * Identifiant du groupe dont un onglet est affiché. À utiliser à la place de
 * `useLocalSearchParams` : un onglet ouvert depuis la barre ne reçoit pas les paramètres de l'adresse.
 */
export function useGroupeCourant(): string {
  const id = useContext(GroupeCourant);
  if (id === undefined) throw new Error('useGroupeCourant hors des onglets d’un groupe');
  return id;
}
