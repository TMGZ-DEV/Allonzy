// Configuration Expo dynamique : reprend app.json et y ajoute l'adresse de l'API
// de l'environnement choisi, lue par l'app dans `extra.urlApi` (src/config).
import type { ConfigContext, ExpoConfig } from 'expo/config';

/** Adresses publiques de l'API (embarquées dans l'app : jamais de secret). */
export const URLS_API = {
  // Simulateur iOS ou navigateur sur la machine qui fait tourner l'API.
  local: 'http://127.0.0.1:3000/api/v1',
  // API du serveur de développement, joignable via Tailscale seulement.
  dev: 'https://allonzy-server.tail2cdbdb.ts.net:8445/api/v1',
} as const;

export type EnvironnementApp = keyof typeof URLS_API;

/**
 * Adresse de l'API : `ALLONZY_API_URL` si elle est donnée (téléphone branché sur une API locale),
 * sinon celle de `APP_ENV` (`dev` par défaut, pour tester sur téléphone).
 */
export function resoudreUrlApi(env: Record<string, string | undefined>): string {
  if (env.ALLONZY_API_URL) return env.ALLONZY_API_URL;
  const nom = env.APP_ENV;
  if (!nom) return URLS_API.dev; // absent ou vide (« APP_ENV= »)
  if (!Object.hasOwn(URLS_API, nom)) {
    throw new Error(`APP_ENV inconnu : « ${nom} » (attendu : ${Object.keys(URLS_API).join(', ')})`);
  }
  return URLS_API[nom as EnvironnementApp];
}

/**
 * Liens universels (iOS) et App Links (Android) des invitations : `https://<hôte>/invitation/…`
 * ouvre l'app. `ALLONZY_LIENS_HOTE` (ex. allonzy.app) doit servir les fichiers d'association
 * (docs/infra/liens-invitation.md) ; absent, seuls les liens `allonzy://` ouvrent l'app.
 * Effet seulement dans un build natif (pas dans Expo Go).
 */
export function liensUniversels(hote: string | undefined): Pick<ExpoConfig, 'ios' | 'android'> {
  if (!hote) return {};
  if (!/^[a-z0-9.-]+$/.test(hote)) {
    throw new Error(`ALLONZY_LIENS_HOTE invalide : « ${hote} » (nom d'hôte seul, sans https://)`);
  }
  return {
    ios: { associatedDomains: [`applinks:${hote}`] },
    android: {
      intentFilters: [
        {
          action: 'VIEW',
          autoVerify: true,
          data: [{ scheme: 'https', host: hote, pathPrefix: '/invitation/' }],
          category: ['BROWSABLE', 'DEFAULT'],
        },
      ],
    },
  };
}

/**
 * Identifiants clients OAuth Google (publics, mais propres au projet Google Cloud : hors du dépôt).
 * Seuls ceux fournis sont gardés ; aucun : pas de bouton Google dans l'app.
 */
export function identifiantsGoogle(
  env: Record<string, string | undefined>,
): Partial<Record<'iosClientId' | 'androidClientId' | 'webClientId', string>> {
  const identifiants = {
    iosClientId: env.ALLONZY_GOOGLE_IOS_CLIENT_ID,
    androidClientId: env.ALLONZY_GOOGLE_ANDROID_CLIENT_ID,
    webClientId: env.ALLONZY_GOOGLE_WEB_CLIENT_ID,
  };
  return Object.fromEntries(Object.entries(identifiants).filter(([, valeur]) => !!valeur));
}

/**
 * Schémas d'URL de l'app : sur iOS, Google revient vers l'identifiant client inversé
 * (`com.googleusercontent.apps.<id>`), qui doit être déclaré dans le build natif.
 */
export function schemasApp(
  schema: ExpoConfig['scheme'],
  iosClientId: string | undefined,
): string[] {
  const schemas = schema === undefined ? [] : Array.isArray(schema) ? schema : [schema];
  if (!iosClientId) return schemas;
  const inverse = iosClientId.split('.').reverse().join('.');
  return [...schemas, inverse];
}

/**
 * Suivi des plantages (docs/infra/suivi-plantages.md) : DSN du projet « allonzy-mobile », public
 * par nature (il ne permet que d'envoyer). Coupé sans DSN et en local (APP_ENV=local ou
 * ALLONZY_API_URL) ; l'environnement affiché est celui de l'API visée.
 */
export function configPlantages(
  env: Record<string, string | undefined>,
): { dsn: string; environnement: string } | undefined {
  const dsn = env.ALLONZY_PLANTAGES_DSN;
  if (!dsn || env.APP_ENV === 'local' || env.ALLONZY_API_URL) return undefined;
  // Même motif que analyserDsn (@allonzy/shared), non importable ici : app.config.ts est lu par Node.
  if (!/^https:\/\/[\w-]+@[a-z0-9.-]+(?::\d{1,5})?(?:\/[\w.-]+)*\/\d+$/i.test(dsn)) {
    throw new Error('ALLONZY_PLANTAGES_DSN invalide (attendu : https://<clé>@<hôte>/<projet>)');
  }
  // APP_ENV vide (« APP_ENV= ») compte comme absent, comme dans resoudreUrlApi.
  const environnement = env.APP_ENV === undefined || env.APP_ENV === '' ? 'dev' : env.APP_ENV;
  return { dsn, environnement };
}

/**
 * Fichier Firebase des notifications Android (docs/infra/notifications-push.md) : chemin donné par
 * la variable EAS de type fichier `GOOGLE_SERVICES_JSON` ; absente, le build se fait sans.
 */
export function fichierFirebase(chemin: string | undefined): Pick<ExpoConfig, 'android'> {
  return chemin ? { android: { googleServicesFile: chemin } } : {};
}

export default ({ config }: ConfigContext): ExpoConfig => {
  // Typé ici : les globales d'expo-modules-core donnent `any` aux variables de process.env.
  const env: Record<string, string | undefined> = process.env;
  const liens = liensUniversels(env.ALLONZY_LIENS_HOTE);
  const google = identifiantsGoogle(process.env);
  return {
    ...config,
    name: config.name ?? 'Allonzy',
    slug: config.slug ?? 'allonzy',
    scheme: schemasApp(config.scheme, google.iosClientId),
    ios: { ...config.ios, ...liens.ios },
    android: {
      ...config.android,
      ...liens.android,
      ...fichierFirebase(env.GOOGLE_SERVICES_JSON).android,
    },
    extra: {
      ...config.extra,
      urlApi: resoudreUrlApi(process.env),
      google,
      plantages: configPlantages(process.env),
    },
  };
};
