import Constants from 'expo-constants';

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
