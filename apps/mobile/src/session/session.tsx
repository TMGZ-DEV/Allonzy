import type { Connexion, Inscription } from '@allonzy/shared';
import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';

import { type ClientApi, clientApi } from '../api';

export interface Session {
  /** Vrai tant que la session stockée n'a pas été vérifiée au démarrage. */
  chargement: boolean;
  connecte: boolean;
  connecter: (identifiants: Connexion) => Promise<void>;
  inscrire: (identifiants: Inscription) => Promise<void>;
  deconnecter: () => Promise<void>;
}

const ContexteSession = createContext<Session | null>(null);

export interface FournisseurSessionProps {
  children: ReactNode;
  /** Client de l'API (remplaçable dans les tests). */
  client?: ClientApi;
}

/** État de connexion partagé par la navigation, adossé aux jetons du client API. */
export function FournisseurSession({ children, client = clientApi }: FournisseurSessionProps) {
  const [chargement, setChargement] = useState(true);
  const [connecte, setConnecte] = useState(false);

  useEffect(() => {
    let actif = true;
    client.quandSessionPerdue(() => {
      if (actif) setConnecte(false);
    });
    void client
      .restaurer()
      .catch(() => false)
      .then((restauree) => {
        if (!actif) return;
        setConnecte(restauree);
        setChargement(false);
      });
    return () => {
      actif = false;
    };
  }, [client]);

  const session = useMemo<Session>(
    () => ({
      chargement,
      connecte,
      connecter: async (identifiants) => {
        await client.connecter(identifiants);
        setConnecte(true);
      },
      inscrire: async (identifiants) => {
        await client.inscrire(identifiants);
        setConnecte(true);
      },
      deconnecter: async () => {
        try {
          await client.deconnecter();
        } finally {
          setConnecte(false);
        }
      },
    }),
    [chargement, connecte, client],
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
