import Constants from 'expo-constants';
import { Platform } from 'react-native';

/**
 * Adresse de l'API, fixée à la construction par app.config.ts (`extra.urlApi`).
 * HTTPS obligatoire hors développement : les jetons (requêtes et temps réel) ne passent pas en clair.
 */
export function lireUrlApi(
  extra: Record<string, unknown> | undefined,
  developpement: boolean = __DEV__,
): string {
  const url = extra?.urlApi;
  if (typeof url !== 'string' || url === '') {
    throw new Error('Adresse de l’API absente de la configuration Expo (extra.urlApi).');
  }
  if (!developpement && !url.startsWith('https://')) {
    throw new Error(`Adresse de l’API en HTTPS obligatoire hors développement : « ${url} ».`);
  }
  return url;
}

export const URL_API = lireUrlApi(Constants.expoConfig?.extra);

/** Identifiants clients OAuth Google de l'app (voir `identifiantsGoogle` dans app.config.ts). */
export interface ConfigGoogle {
  iosClientId?: string;
  androidClientId?: string;
  webClientId?: string;
}

const CLE_PLATEFORME: Partial<Record<typeof Platform.OS, keyof ConfigGoogle>> = {
  ios: 'iosClientId',
  android: 'androidClientId',
  web: 'webClientId',
};

/** Configuration Google, ou null si l'identifiant de cette plateforme manque (pas de bouton Google). */
export function lireConfigGoogle(
  extra: Record<string, unknown> | undefined,
  plateforme: typeof Platform.OS = Platform.OS,
): ConfigGoogle | null {
  const google = extra?.google;
  if (typeof google !== 'object' || google === null) return null;
  const config: ConfigGoogle = {};
  for (const cle of ['iosClientId', 'androidClientId', 'webClientId'] as const) {
    const valeur: unknown = (google as Record<string, unknown>)[cle];
    if (typeof valeur === 'string' && valeur) config[cle] = valeur;
  }
  const cle = CLE_PLATEFORME[plateforme];
  return cle && config[cle] ? config : null;
}

export const CONFIG_GOOGLE = lireConfigGoogle(Constants.expoConfig?.extra);
