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

/** Au plus ce nombre d'envois par minute : des 500 en boucle n'épuisent pas le quota ni le réseau. */
export const ENVOIS_PAR_MINUTE = 30;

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
  maintenant: () => number = Date.now,
): SuiviPlantages | undefined {
  const destination = config.PLANTAGES_DSN ? analyserDsn(config.PLANTAGES_DSN) : null;
  if (!destination || !config.PLANTAGES_ENVIRONNEMENT) return undefined;
  const contexte: ContextePlantages = {
    version: `allonzy-api@${config.PLANTAGES_VERSION ?? versionPaquet()}`,
    environnement: config.PLANTAGES_ENVIRONNEMENT,
    plateforme: 'node',
  };
  const enCours = new Set<Promise<void>>();
  let debutFenetre = 0;
  let envoisFenetre = 0;
  return {
    signaler(err, etiquettes) {
      const instant = maintenant();
      if (instant - debutFenetre >= 60_000) {
        debutFenetre = instant;
        envoisFenetre = 0;
      }
      if (envoisFenetre >= ENVOIS_PAR_MINUTE) return;
      envoisFenetre++;
      let evenement: Record<string, unknown>;
      try {
        evenement = creerEvenementPlantage(err, contexte, etiquettes);
      } catch {
        // Le signalement ne doit jamais empêcher la réponse 500 ni l'arrêt du processus.
        logger.warn('signalement du plantage impossible à construire');
        return;
      }
      const envoi = envoyerPlantage(destination, evenement, envoyer).then((accepte) => {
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
