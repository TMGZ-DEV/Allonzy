import {
  analyserDsn,
  type ContextePlantages,
  creerEvenementPlantage,
  type DestinationPlantages,
  type EnvoyeurPlantages,
  envoyerPlantage,
} from '@allonzy/shared';
import Constants from 'expo-constants';
import { Platform } from 'react-native';

// Suivi des plantages de l'app : erreurs JavaScript non rattrapées et erreurs d'affichage.
// Sans SDK natif (Expo Go) : un plantage natif n'est pas vu. Aucune donnée de l'utilisateur
// n'est jointe (voir @allonzy/shared, plantages.ts).

/** Délai maximal d'un envoi : une erreur fatale ne retient pas la fermeture de l'app plus longtemps. */
const DELAI_ENVOI_MS = 3000;

/** fetch avec délai ; AbortController + setTimeout car AbortSignal.timeout manque dans Hermes. */
const envoyerParFetch: EnvoyeurPlantages = async (url, init) => {
  const controleur = new AbortController();
  const minuterie = setTimeout(() => {
    controleur.abort();
  }, DELAI_ENVOI_MS);
  try {
    return await fetch(url, { ...init, signal: controleur.signal });
  } finally {
    clearTimeout(minuterie);
  }
};
type GestionnaireGlobal = (erreur: unknown, fatale?: boolean) => void;
interface UtilitairesErreurs {
  getGlobalHandler: () => GestionnaireGlobal;
  setGlobalHandler: (gestionnaire: GestionnaireGlobal) => void;
}

interface Suivi {
  destination: DestinationPlantages;
  contexte: ContextePlantages;
  envoyer: EnvoyeurPlantages;
}

let suivi: Suivi | null = null;

/** Configuration posée par app.config.ts (`extra.plantages`), ou null si le suivi est coupé. */
export function lireConfigPlantages(
  extra: Record<string, unknown> | undefined,
): { destination: DestinationPlantages; environnement: string } | null {
  const brut = extra?.plantages as { dsn?: unknown; environnement?: unknown } | undefined;
  if (typeof brut?.dsn !== 'string' || typeof brut.environnement !== 'string') return null;
  const destination = analyserDsn(brut.dsn);
  return destination ? { destination, environnement: brut.environnement } : null;
}

/** Signale une erreur ; sans effet si le suivi est coupé. Ne lève jamais. */
export function signalerPlantage(
  erreur: unknown,
  etiquettes: Record<string, string> = {},
): Promise<boolean> {
  if (!suivi) return Promise.resolve(false);
  return envoyerPlantage(
    suivi.destination,
    creerEvenementPlantage(erreur, suivi.contexte, etiquettes),
    suivi.envoyer,
  );
}

/**
 * Branche le suivi sur le gestionnaire global d'erreurs de React Native. Une erreur fatale
 * est envoyée avant de rendre la main au gestionnaire précédent (qui ferme l'app en production).
 * Coupé dans les tests (jest) et sans configuration. Rend true si le suivi est actif.
 */
export function installerSuiviPlantages({
  extra = Constants.expoConfig?.extra,
  version = Constants.expoConfig?.version ?? 'inconnue',
  utilitaires = (globalThis as { ErrorUtils?: UtilitairesErreurs }).ErrorUtils,
  envoyer = envoyerParFetch,
  enTest = process.env.NODE_ENV === 'test',
}: {
  extra?: Record<string, unknown>;
  version?: string;
  utilitaires?: UtilitairesErreurs;
  envoyer?: EnvoyeurPlantages;
  enTest?: boolean;
} = {}): boolean {
  const config = lireConfigPlantages(extra);
  if (enTest || !config || !utilitaires || suivi) return false;
  suivi = {
    destination: config.destination,
    contexte: {
      version: `allonzy-mobile@${version}`,
      environnement: config.environnement,
      plateforme: 'javascript',
      etiquettes: { systeme: Platform.OS, versionSysteme: String(Platform.Version) },
    },
    envoyer,
  };
  const precedent = utilitaires.getGlobalHandler();
  utilitaires.setGlobalHandler((erreur, fatale = false) => {
    const envoi = signalerPlantage(erreur, { fatale: String(fatale) });
    if (fatale)
      void envoi.finally(() => {
        precedent(erreur, fatale);
      });
    else precedent(erreur, fatale);
  });
  return true;
}

/** Pour les tests : oublie le suivi installé. */
export function reinitialiserSuiviPlantages(): void {
  suivi = null;
}
