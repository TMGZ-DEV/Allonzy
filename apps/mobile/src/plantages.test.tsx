import { afterEach, describe, expect, it, jest } from '@jest/globals';
import { fireEvent, render, screen } from '@testing-library/react-native';

import type { EnvoyeurPlantages } from '@allonzy/shared';
import { initialWindowMetrics, SafeAreaProvider } from 'react-native-safe-area-context';

import { configPlantages } from '../app.config';
import { ErrorBoundary } from './app/_layout';
import {
  installerSuiviPlantages,
  lireConfigPlantages,
  reinitialiserSuiviPlantages,
  signalerPlantage,
} from './plantages';

const DSN = 'https://clepublique@o1.ingest.de.sentry.io/7';
const EXTRA = { plantages: { dsn: DSN, environnement: 'dev' } };

type Gestionnaire = (erreur: unknown, fatale?: boolean) => void;

function utilitairesSimules() {
  const precedent = jest.fn<Gestionnaire>();
  let actuel: Gestionnaire = precedent;
  return {
    precedent,
    lever: (erreur: unknown, fatale?: boolean) => {
      actuel(erreur, fatale);
    },
    utilitaires: {
      getGlobalHandler: () => actuel,
      setGlobalHandler: (g: Gestionnaire) => {
        actuel = g;
      },
    },
  };
}

function fetchSimule() {
  return jest.fn<EnvoyeurPlantages>().mockResolvedValue({ ok: true });
}

/** Événement Sentry contenu dans le n-ième envoi. */
function evenement(fetch: ReturnType<typeof fetchSimule>, n = 0): Record<string, unknown> {
  const corps = fetch.mock.calls[n]?.[1].body ?? '';
  return JSON.parse(corps.split('\n')[2] ?? 'null') as Record<string, unknown>;
}

afterEach(() => {
  reinitialiserSuiviPlantages();
});

describe('configuration du suivi (app.config.ts)', () => {
  it('actif avec un DSN, environnement de l’API visée', () => {
    expect(configPlantages({ ALLONZY_PLANTAGES_DSN: DSN })).toEqual({
      dsn: DSN,
      environnement: 'dev',
    });
  });

  it('coupé sans DSN et en local', () => {
    expect(configPlantages({})).toBeUndefined();
    expect(configPlantages({ ALLONZY_PLANTAGES_DSN: DSN, APP_ENV: 'local' })).toBeUndefined();
    expect(
      configPlantages({ ALLONZY_PLANTAGES_DSN: DSN, ALLONZY_API_URL: 'http://10.0.2.2:3000' }),
    ).toBeUndefined();
  });

  it('refuse un DSN mal formé sans le recopier', () => {
    expect(() => configPlantages({ ALLONZY_PLANTAGES_DSN: 'http://secret@hote/1' })).toThrow(
      'ALLONZY_PLANTAGES_DSN invalide',
    );
    expect(() => configPlantages({ ALLONZY_PLANTAGES_DSN: 'http://secret@hote/1' })).not.toThrow(
      'secret',
    );
  });

  it('accepte et refuse les mêmes DSN que l’app', () => {
    for (const dsn of [
      DSN,
      'https://cle@glitchtip.exemple:8443/chemin/7',
      'https://cl+e@hote/1',
      'https://cle@hote/projet',
    ]) {
      const auBuild = (() => {
        try {
          return configPlantages({ ALLONZY_PLANTAGES_DSN: dsn }) !== undefined;
        } catch {
          return false;
        }
      })();
      const aLExecution =
        lireConfigPlantages({ plantages: { dsn, environnement: 'dev' } }) !== null;
      expect(auBuild).toBe(aLExecution);
    }
  });

  it('lit extra.plantages dans l’app', () => {
    expect(lireConfigPlantages(EXTRA)?.destination.url).toBe(
      'https://o1.ingest.de.sentry.io/api/7/envelope/',
    );
    expect(lireConfigPlantages({})).toBeNull();
    expect(
      lireConfigPlantages({ plantages: { dsn: 'http://x@y/1', environnement: 'dev' } }),
    ).toBeNull();
  });
});

describe('suivi des plantages de l’app', () => {
  it('coupé dans les tests et sans configuration', async () => {
    const { utilitaires } = utilitairesSimules();
    expect(installerSuiviPlantages({ extra: EXTRA, utilitaires })).toBe(false);
    expect(installerSuiviPlantages({ extra: {}, utilitaires, enTest: false })).toBe(false);
    expect(await signalerPlantage(new Error('x'))).toBe(false);
  });

  it('signale une erreur fatale avec version et environnement, puis rend la main', async () => {
    const { utilitaires, precedent, lever } = utilitairesSimules();
    const fetch = fetchSimule();
    expect(
      installerSuiviPlantages({
        extra: EXTRA,
        version: '0.1.0',
        utilitaires,
        envoyer: fetch,
        enTest: false,
      }),
    ).toBe(true);
    const erreur = new Error('profil introuvable pour carla@exemple.fr');
    lever(erreur, true);
    expect(precedent).not.toHaveBeenCalled(); // attend l'envoi avant de fermer l'app
    await new Promise((r) => setTimeout(r, 0));
    expect(precedent).toHaveBeenCalledWith(erreur, true);
    const envoye = evenement(fetch);
    expect(envoye).toMatchObject({
      release: 'allonzy-mobile@0.1.0',
      environment: 'dev',
      platform: 'javascript',
      tags: { fatale: 'true', systeme: expect.any(String) },
    });
    expect(JSON.stringify(envoye)).not.toContain('carla@');
  });

  it('une erreur non fatale passe tout de suite au gestionnaire précédent', () => {
    const { utilitaires, precedent, lever } = utilitairesSimules();
    installerSuiviPlantages({ extra: EXTRA, utilitaires, envoyer: fetchSimule(), enTest: false });
    lever(new Error('x'), false);
    expect(precedent).toHaveBeenCalledTimes(1);
  });

  it('rend la main même si l’envoi échoue', async () => {
    const { utilitaires, precedent, lever } = utilitairesSimules();
    const fetch = fetchSimule().mockRejectedValue(new Error('hors ligne'));
    installerSuiviPlantages({ extra: EXTRA, utilitaires, envoyer: fetch, enTest: false });
    lever(new Error('x'), true);
    await new Promise((r) => setTimeout(r, 0));
    expect(precedent).toHaveBeenCalledTimes(1);
  });
});

describe('promesses rejetées', () => {
  it('signale une promesse rejetée non traitée', async () => {
    const { utilitaires } = utilitairesSimules();
    const fetch = fetchSimule();
    let surNonTraitee: ((id: number, raison: unknown) => void) | undefined;
    installerSuiviPlantages({
      extra: EXTRA,
      utilitaires,
      envoyer: fetch,
      enTest: false,
      suiviPromesses: (options) => {
        surNonTraitee = options.onUnhandled;
      },
    });
    const avertir = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    surNonTraitee?.(1, new Error('réseau'));
    avertir.mockRestore();
    await new Promise((r) => setTimeout(r, 0));
    expect(evenement(fetch)).toMatchObject({ tags: { origine: 'promesse' } });
  });
});

describe('erreur d’affichage', () => {
  it('signale l’erreur et propose de réessayer', async () => {
    const { utilitaires } = utilitairesSimules();
    const fetch = fetchSimule();
    installerSuiviPlantages({ extra: EXTRA, utilitaires, envoyer: fetch, enTest: false });
    const retry = jest.fn(() => Promise.resolve());
    // Expo Router rend la frontière d'erreur sous son propre SafeAreaProvider.
    await render(
      <SafeAreaProvider
        initialMetrics={
          initialWindowMetrics ?? {
            frame: { x: 0, y: 0, width: 390, height: 844 },
            insets: { top: 0, left: 0, right: 0, bottom: 0 },
          }
        }
      >
        <ErrorBoundary error={new Error('écran cassé')} retry={retry} />
      </SafeAreaProvider>,
    );
    expect(await screen.findByText('Un problème est survenu.')).toBeTruthy();
    expect(evenement(fetch)).toMatchObject({ tags: { origine: 'affichage' } });
    await fireEvent.press(screen.getByText('Réessayer'));
    expect(retry).toHaveBeenCalled();
  });
});
