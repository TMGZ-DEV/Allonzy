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

// Suivi des plantages de l'app : erreurs JavaScript non rattrapées, promesses rejetées non traitées
// et erreurs d'affichage.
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

/** Suivi des promesses rejetées de Hermes (elles ne passent pas par ErrorUtils). */
type SuiviPromesses = (options: {
  allRejections: boolean;
  onUnhandled: (id: number, raison: unknown) => void;
  onHandled: (id: number) => void;
}) => void;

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
  try {
    return envoyerPlantage(
      suivi.destination,
      creerEvenementPlantage(erreur, suivi.contexte, etiquettes),
      suivi.envoyer,
    );
  } catch {
    // Construction impossible (erreur exotique) : le plantage suit son cours sans signalement.
    return Promise.resolve(false);
  }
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
  suiviPromesses = (
    globalThis as { HermesInternal?: { enablePromiseRejectionTracker?: SuiviPromesses } }
  ).HermesInternal?.enablePromiseRejectionTracker,
  enTest = process.env.NODE_ENV === 'test',
}: {
  extra?: Record<string, unknown>;
  version?: string;
  utilitaires?: UtilitairesErreurs;
  envoyer?: EnvoyeurPlantages;
  suiviPromesses?: SuiviPromesses;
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
  // Remplace le suivi de React Native, actif en développement seulement, dont on garde l'avertissement.
  suiviPromesses?.({
    allRejections: true,
    onUnhandled: (_id, raison) => {
      void signalerPlantage(raison, { origine: 'promesse' });
      // eslint-disable-next-line no-console -- avertissement de React Native en développement, conservé
      if (__DEV__) console.warn('Promesse rejetée non traitée', raison);
    },
    onHandled: () => undefined,
  });
  return true;
}

/** Pour les tests : oublie le suivi installé. */
export function reinitialiserSuiviPlantages(): void {
  suivi = null;
}
