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
  const { connecte } = useSession();
  const [etat, setEtat] = useState(() => ({ client: creerClientRequetes(), connecte }));
  // Déconnexion ou session perdue : un cache neuf dès ce rendu, rien du compte précédent
  // ne reste lisible (l'ancien est vidé juste après).
  if (etat.connecte !== connecte) {
    setEtat({ client: connecte ? etat.client : creerClientRequetes(), connecte });
  }
  const { client } = etat;

  useEffect(() => {
    suivrePremierPlan();
  }, []);

  useEffect(
    () => () => {
      client.clear();
    },
    [client],
  );

  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}
