import { focusManager, QueryClientProvider } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { AppState, type AppStateStatus, Platform } from 'react-native';

import { useSession } from '../session/session';
import { creerClientRequetes } from './clientRequetes';

/**
 * Au retour de l'app au premier plan, les requêtes affichées et périmées sont relancées
 * (sur le web, TanStack Query écoute déjà la visibilité de la page).
 */
export function suivrePremierPlan(): void {
  if (Platform.OS === 'web') return;
  focusManager.setEventListener((changerFocus) => {
    const abonnement = AppState.addEventListener('change', (etat: AppStateStatus) => {
      changerFocus(etat === 'active');
    });
    return () => {
      abonnement.remove();
    };
  });
}

/** Cache des requêtes partagé par tous les écrans, à placer sous FournisseurSession. */
export function FournisseurDonnees({ children }: { children: ReactNode }) {
  const [client] = useState(creerClientRequetes);
  const { connecte } = useSession();

  useEffect(() => {
    suivrePremierPlan();
  }, []);

  // Déconnexion ou session perdue : rien des données du compte précédent ne reste en cache.
  useEffect(() => {
    if (!connecte) client.clear();
  }, [connecte, client]);

  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}
