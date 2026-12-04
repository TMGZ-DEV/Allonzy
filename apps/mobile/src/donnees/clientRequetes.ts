import { QueryClient } from '@tanstack/react-query';

import { ErreurClientApi } from '../api';

const MESSAGE_PAR_DEFAUT = 'Une erreur est survenue. Réessaie.';

/**
 * Message français à afficher pour une erreur de requête : celui de l'API (format commun
 * `{ erreur: { code, message } }`, déjà en français) ou un message générique.
 */
export function messageErreur(erreur: unknown): string {
  return erreur instanceof ErreurClientApi ? erreur.message : MESSAGE_PAR_DEFAUT;
}

/** Nouvel essai seulement si l'erreur peut passer seule : réseau ou serveur (5xx), deux fois au plus. */
export function doitReessayer(echecs: number, erreur: unknown): boolean {
  if (echecs >= 2) return false;
  if (!(erreur instanceof ErreurClientApi)) return false;
  return erreur.statut === 0 || erreur.statut >= 500;
}

/** Cache des requêtes de l'app : une instance par arbre React (une par test). */
export function creerClientRequetes(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        // Données fraîches 30 s : revenir sur un écran ne relance pas la requête aussitôt.
        staleTime: 30_000,
        retry: doitReessayer,
      },
      mutations: { retry: false },
    },
  });
}
