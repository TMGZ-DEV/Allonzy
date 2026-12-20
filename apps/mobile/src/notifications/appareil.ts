// Notifications push du téléphone (T11.0) : autorisation et jeton Expo Push, relié au compte.
import Constants from 'expo-constants';
import * as Notifications from 'expo-notifications';
import { AndroidImportance } from 'expo-notifications';
import { Platform } from 'react-native';

import type { ClientApi } from '../api';

/**
 * Identifiant du projet EAS, écrit dans `extra.eas.projectId` par `eas init`
 * (docs/infra/notifications-push.md). Absent : pas de jeton, donc pas de notification.
 */
export function lireProjectId(extra: Record<string, unknown> | undefined): string | null {
  const eas = extra?.eas as { projectId?: unknown } | undefined;
  return typeof eas?.projectId === 'string' && eas.projectId !== '' ? eas.projectId : null;
}

/**
 * Relie ce téléphone au compte connecté si les notifications sont autorisées. Avec `demander`,
 * pose d'abord la question du système si elle n'a jamais été refusée. Ne rejette jamais :
 * sans autorisation, sans réseau ou dans un simulateur, l'app marche sans notifications.
 */
export async function enregistrerAppareil(
  client: ClientApi,
  { demander = false }: { demander?: boolean } = {},
): Promise<boolean> {
  const projectId = lireProjectId(Constants.expoConfig?.extra);
  if (!projectId || Platform.OS === 'web') return false;
  try {
    let permission = await Notifications.getPermissionsAsync();
    if (!permission.granted) {
      if (!demander || !permission.canAskAgain) return false;
      // Android 13+ : la question n'apparaît qu'une fois un canal créé.
      if (Platform.OS === 'android') {
        await Notifications.setNotificationChannelAsync('default', {
          name: 'Notifications',
          importance: AndroidImportance.DEFAULT,
        });
      }
      permission = await Notifications.requestPermissionsAsync();
      if (!permission.granted) return false;
    }
    const { data: jeton } = await Notifications.getExpoPushTokenAsync({ projectId });
    await client.enregistrerAppareil(jeton);
    return true;
  } catch {
    return false;
  }
}
