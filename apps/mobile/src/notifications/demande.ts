import { useEffect } from 'react';

import { useSession } from '../session/session';
import { demanderNotifications } from './appareil';

/**
 * Demande l'autorisation au bon moment : à l'ouverture d'un groupe, quand les notifications
 * (messages, dépenses du groupe) ont un sens, jamais au premier lancement de l'app.
 */
export function useDemanderNotifications(): void {
  const { client } = useSession();
  useEffect(() => {
    void demanderNotifications(client);
  }, [client]);
}
