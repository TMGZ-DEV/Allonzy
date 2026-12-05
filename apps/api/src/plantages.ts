import { readFileSync } from 'node:fs';

import {
  analyserDsn,
  type ContextePlantages,
  creerEvenementPlantage,
  type EnvoyeurPlantages,
  envoyerPlantage,
} from '@allonzy/shared';
import type { Logger } from 'pino';

import type { Config } from './config';
import type { SignalerPlantage } from './erreurs';

/** Délai maximal d'un envoi : un service lent ne retient pas l'arrêt du processus. */
const DELAI_ENVOI_MS = 3000;

const envoyerParFetch: EnvoyeurPlantages = (url, init) =>
  fetch(url, { ...init, signal: AbortSignal.timeout(DELAI_ENVOI_MS) });

/** Suivi des plantages de l'API ; `attendre` laisse partir les envois en cours (avant un arrêt). */
export interface SuiviPlantages {
  signaler: SignalerPlantage;
  attendre: () => Promise<void>;
}

function versionPaquet(): string {
  const paquet = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')) as {
    version?: unknown;
  };
  return typeof paquet.version === 'string' ? paquet.version : 'inconnue';
}

/**
 * Suivi branché sur le DSN de la configuration, ou undefined s'il est absent (local, tests).
 * Un envoi raté est journalisé en avertissement, sans l'erreur d'origine (déjà journalisée).
 */
export function creerSuiviPlantages(
  config: Pick<Config, 'PLANTAGES_DSN' | 'PLANTAGES_ENVIRONNEMENT' | 'PLANTAGES_VERSION'>,
  logger: Logger,
  envoyer: EnvoyeurPlantages = envoyerParFetch,
): SuiviPlantages | undefined {
  const destination = config.PLANTAGES_DSN ? analyserDsn(config.PLANTAGES_DSN) : null;
  if (!destination || !config.PLANTAGES_ENVIRONNEMENT) return undefined;
  const contexte: ContextePlantages = {
    version: `allonzy-api@${config.PLANTAGES_VERSION ?? versionPaquet()}`,
    environnement: config.PLANTAGES_ENVIRONNEMENT,
    plateforme: 'node',
  };
  const enCours = new Set<Promise<void>>();
  return {
    signaler(err, etiquettes) {
      const envoi = envoyerPlantage(
        destination,
        creerEvenementPlantage(err, contexte, etiquettes),
        envoyer,
      ).then((accepte) => {
        if (!accepte) logger.warn('signalement du plantage refusé ou impossible');
      });
      enCours.add(envoi);
      void envoi.finally(() => enCours.delete(envoi));
    },
    async attendre() {
      await Promise.all(enCours);
    },
  };
}

/**
 * Erreurs hors requête (promesse rejetée sans gestionnaire, exception non rattrapée) :
 * journalisées, signalées, puis arrêt du processus (Docker le relance), comme sans gestionnaire.
 */
export function surveillerProcessus(suivi: SuiviPlantages, logger: Logger): void {
  const arreter = (err: unknown, origine: string) => {
    logger.fatal({ err }, origine);
    suivi.signaler(err, { origine });
    void suivi.attendre().finally(() => process.exit(1));
  };
  process.on('uncaughtException', (err) => {
    arreter(err, 'exception non rattrapée');
  });
  process.on('unhandledRejection', (raison) => {
    arreter(raison, 'promesse rejetée non traitée');
  });
}
