import { useEffect } from 'react';

import { useSession } from '../session/session';
import { enregistrerAppareil } from './appareil';

/** Question déjà posée pendant ce lancement de l'app : on ne la repose pas à chaque groupe ouvert. */
let demandeFaite = false;

/** Pour les tests : oublie que la question a été posée. */
export function oublierDemandeNotifications(): void {
  demandeFaite = false;
}

/**
 * Demande l'autorisation au bon moment : à l'ouverture d'un groupe, quand les notifications
 * (messages, dépenses du groupe) ont un sens, jamais au premier lancement de l'app.
 */
export function useDemanderNotifications(): void {
  const { client } = useSession();
  useEffect(() => {
    if (demandeFaite) return;
    demandeFaite = true;
    void enregistrerAppareil(client, { demander: true });
  }, [client]);
}
