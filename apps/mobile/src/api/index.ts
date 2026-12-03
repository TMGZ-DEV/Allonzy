import * as SecureStore from 'expo-secure-store';

import { ClientApi, type StockageJeton } from './client';

export { ClientApi, ErreurClientApi, type StockageJeton } from './client';

const CLE_JETON = 'allonzy.jetonRafraichissement';

/** Jeton de rafraîchissement dans le trousseau (iOS) ou le Keystore (Android), jamais en clair. */
export const stockageSecurise: StockageJeton = {
  lire: () => SecureStore.getItemAsync(CLE_JETON),
  ecrire: (jeton) => SecureStore.setItemAsync(CLE_JETON, jeton),
  effacer: () => SecureStore.deleteItemAsync(CLE_JETON),
};

/**
 * Adresse de l'API : EXPO_PUBLIC_API_URL (publique, embarquée dans l'app : jamais de secret).
 * shortcut: défaut local en développement ; HTTPS obligatoire quand la production existera.
 */
export const URL_API = process.env.EXPO_PUBLIC_API_URL ?? 'http://127.0.0.1:3000/api/v1';

export const clientApi = new ClientApi(URL_API, stockageSecurise);
