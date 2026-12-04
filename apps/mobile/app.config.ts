// Configuration Expo dynamique : reprend app.json et y ajoute l'adresse de l'API
// de l'environnement choisi, lue par l'app dans `extra.urlApi` (src/config).
import type { ConfigContext, ExpoConfig } from 'expo/config';

/** Adresses publiques de l'API (embarquées dans l'app : jamais de secret). */
export const URLS_API = {
  // Simulateur ou navigateur sur la machine qui fait tourner l'API.
  local: 'http://127.0.0.1:3000/api/v1',
  // API du serveur de développement, joignable via Tailscale seulement.
  dev: 'https://allonzy-server.tail2cdbdb.ts.net:8445/api/v1',
} as const;

export type EnvironnementApp = keyof typeof URLS_API;

/**
 * Adresse de l'API : `API_URL` si elle est donnée (téléphone branché sur une API locale),
 * sinon celle de `APP_ENV` (`dev` par défaut, pour tester sur téléphone).
 */
export function resoudreUrlApi(env: Record<string, string | undefined>): string {
  if (env.API_URL) return env.API_URL;
  const nom = env.APP_ENV ?? 'dev';
  if (!(nom in URLS_API)) {
    throw new Error(`APP_ENV inconnu : « ${nom} » (attendu : ${Object.keys(URLS_API).join(', ')})`);
  }
  return URLS_API[nom as EnvironnementApp];
}

export default ({ config }: ConfigContext): ExpoConfig => ({
  ...config,
  name: config.name ?? 'Allonzy',
  slug: config.slug ?? 'allonzy',
  extra: { ...config.extra, urlApi: resoudreUrlApi(process.env) },
});
