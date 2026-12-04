import * as SecureStore from 'expo-secure-store';

/** Stockage chiffré : trousseau (iOS) ou Keystore (Android). Version web : `stockage.web.ts`. */
export const stockage = {
  lire: (cle: string) => SecureStore.getItemAsync(cle),
  ecrire: (cle: string, valeur: string) => SecureStore.setItemAsync(cle, valeur),
  effacer: (cle: string) => SecureStore.deleteItemAsync(cle),
};
