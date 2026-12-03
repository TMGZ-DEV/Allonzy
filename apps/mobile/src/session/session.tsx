import { createContext, useContext, useMemo, useState } from 'react';
import type { ReactNode } from 'react';

export interface Session {
  connecte: boolean;
  connecter: () => void;
  deconnecter: () => void;
}

const ContexteSession = createContext<Session | null>(null);

export interface FournisseurSessionProps {
  children: ReactNode;
}

/**
 * État de connexion partagé par la navigation.
 * shortcut: session simulée en mémoire, sans appel à l'API ni jeton, jusqu'à T13.3.
 */
export function FournisseurSession({ children }: FournisseurSessionProps) {
  const [connecte, setConnecte] = useState(false);
  const session = useMemo<Session>(
    () => ({
      connecte,
      connecter: () => {
        setConnecte(true);
      },
      deconnecter: () => {
        setConnecte(false);
      },
    }),
    [connecte],
  );
  return <ContexteSession.Provider value={session}>{children}</ContexteSession.Provider>;
}

export function useSession(): Session {
  const session = useContext(ContexteSession);
  if (!session) {
    throw new Error('useSession doit être appelé sous FournisseurSession.');
  }
  return session;
}
