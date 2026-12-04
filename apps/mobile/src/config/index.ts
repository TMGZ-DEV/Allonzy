import Constants from 'expo-constants';

/** Adresse de l'API, fixée à la construction par app.config.ts (`extra.urlApi`). */
export function lireUrlApi(extra: Record<string, unknown> | undefined): string {
  const url = extra?.urlApi;
  if (typeof url !== 'string' || url === '') {
    throw new Error('Adresse de l’API absente de la configuration Expo (extra.urlApi).');
  }
  return url;
}

export const URL_API = lireUrlApi(Constants.expoConfig?.extra);
