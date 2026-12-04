import * as SecureStore from 'expo-secure-store';

import { URL_API } from '../config';
import { ClientApi, type StockageJeton } from './client';

export { ClientApi, ErreurClientApi, type StockageJeton } from './client';

const CLE_JETON = 'allonzy.jetonRafraichissement';

/** Jeton de rafraîchissement dans le trousseau (iOS) ou le Keystore (Android), jamais en clair. */
export const stockageSecurise: StockageJeton = {
  lire: () => SecureStore.getItemAsync(CLE_JETON),
  ecrire: (jeton) => SecureStore.setItemAsync(CLE_JETON, jeton),
  effacer: () => SecureStore.deleteItemAsync(CLE_JETON),
};

export const clientApi = new ClientApi(URL_API, stockageSecurise);
