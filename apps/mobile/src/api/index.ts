import configuration from '../../app.json';
import { URL_API } from '../config';
import { stockage } from '../stockage';
import { ClientApi, type StockageJeton } from './client';

export { ClientApi, ErreurClientApi, type StockageJeton } from './client';

const CLE_JETON = 'allonzy.jetonRafraichissement';
/** Jeton de rafraîchissement dans le trousseau (iOS) ou le Keystore (Android) ; en clair dans l’aperçu web (`stockage.web.ts`). */
/** Jeton de rafraîchissement dans le trousseau (iOS) ou le Keystore (Android), jamais en clair. */
export const stockageSecurise: StockageJeton = {
  lire: () => stockage.lire(CLE_JETON),
  ecrire: (jeton) => stockage.ecrire(CLE_JETON, jeton),
  effacer: () => stockage.effacer(CLE_JETON),
};

export const clientApi = new ClientApi(
  URL_API,
  stockageSecurise,
  undefined,
  // Même source que l'écran d'accueil : la version native, qui fixe aussi la runtimeVersion.
  configuration.expo.version,
);
