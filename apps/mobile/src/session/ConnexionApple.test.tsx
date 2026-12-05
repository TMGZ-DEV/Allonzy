// Parcours « Continuer avec Apple » sur les vraies routes, avec Apple et l'API simulés.
import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { render } from '@testing-library/react-native';
import { fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';
import path from 'node:path';
import type * as ReactNative from 'react-native';

import { type ApiSimulee, simulerApi } from '../test/apiSimulee';
import { ConnexionApple } from './ConnexionApple';

jest.mock('expo-secure-store', () => {
  const valeurs = new Map<string, string>();
  return {
    getItemAsync: (cle: string) => Promise.resolve(valeurs.get(cle) ?? null),
    setItemAsync: (cle: string, valeur: string) => {
      valeurs.set(cle, valeur);
      return Promise.resolve();
    },
    deleteItemAsync: (cle: string) => {
      valeurs.delete(cle);
      return Promise.resolve();
    },
  };
});

jest.mock('expo-constants', () => {
  const reel = jest.requireActual<{ default: { expoConfig?: Record<string, unknown> } }>(
    'expo-constants',
  );
  const expoConfig = { ...reel.default.expoConfig, extra: { urlApi: 'http://api.test/api/v1' } };
  return { __esModule: true, default: { ...reel.default, expoConfig } };
});

/** Ce que la fenêtre d'Apple rendra au prochain appui (réponse ou erreur). */
const apple: { disponible: boolean; resultat: unknown; options: unknown } = {
  disponible: true,
  resultat: null,
  options: null,
};

jest.mock('expo-apple-authentication', () => {
  const { Pressable, Text } = jest.requireActual<typeof ReactNative>('react-native');
  return {
    isAvailableAsync: () => Promise.resolve(apple.disponible),
    signInAsync: (options: unknown) => {
      apple.options = options;
      return apple.resultat instanceof Error
        ? Promise.reject(apple.resultat)
        : Promise.resolve(apple.resultat);
    },
    AppleAuthenticationScope: { FULL_NAME: 0, EMAIL: 1 },
    AppleAuthenticationButtonType: { CONTINUE: 1 },
    AppleAuthenticationButtonStyle: { WHITE: 0, BLACK: 2 },
    // Bouton natif remplacé par un bouton simple portant le libellé qu'Apple affiche en français.
    AppleAuthenticationButton: ({ onPress }: { onPress: () => void }) => (
      <Pressable accessibilityRole="button" onPress={onPress}>
        <Text>Continuer avec Apple</Text>
      </Pressable>
    ),
  };
});

const routes = path.join(__dirname, '..', 'app');
let api: ApiSimulee;

beforeEach(() => {
  api = simulerApi();
  global.fetch = api.fetch;
  apple.disponible = true;
  apple.options = null;
});

/** Corps envoyé à POST /auth/apple. */
function corpsApple(): unknown {
  const appel = api.fetch.mock.calls.find(
    ([url]) => typeof url === 'string' && url.endsWith('/auth/apple'),
  );
  return appel ? JSON.parse(appel[1]?.body as string) : undefined;
}

async function continuerAvecApple(resultat: unknown) {
  apple.resultat = resultat;
  await renderRouter(routes, { initialUrl: '/' });
  await fireEvent.press(await screen.findByText('Continuer avec Apple'));
}

describe('Continuer avec Apple', () => {
  it('au premier passage, envoie jeton et prénom puis ouvre la création du profil préremplie', async () => {
    await continuerAvecApple({
      identityToken: 'apple-nouveau',
      fullName: { givenName: ' Ana ', familyName: 'Lopez' },
    });

    expect(await screen.findByText('Crée ton profil')).toBeTruthy();
    expect(screen).toHavePathname('/creer-profil');
    expect(corpsApple()).toEqual({ jetonIdentite: 'apple-nouveau', prenom: 'Ana' });
    expect(apple.options).toEqual({ requestedScopes: [0, 1] });
    expect(screen.getByDisplayValue('Ana')).toBeTruthy();
  });

  it('envoie un prénom null quand Apple ne le donne plus', async () => {
    await continuerAvecApple({ identityToken: 'apple-nouveau', fullName: null });

    expect(await screen.findByText('Crée ton profil')).toBeTruthy();
    expect(corpsApple()).toEqual({ jetonIdentite: 'apple-nouveau', prenom: null });
  });

  it('affiche le refus de l’API et reste sur l’accueil', async () => {
    await continuerAvecApple({ identityToken: 'apple-refuse', fullName: null });

    expect(await screen.findByText('Connexion Apple refusée.')).toBeTruthy();
    expect(screen).toHavePathname('/bienvenue');
  });

  it('garde le prénom d’Apple pour un réessai après un refus de l’API', async () => {
    await continuerAvecApple({ identityToken: 'apple-refuse', fullName: { givenName: 'Ana' } });
    expect(await screen.findByText('Connexion Apple refusée.')).toBeTruthy();

    apple.resultat = { identityToken: 'apple-nouveau', fullName: null };
    await fireEvent.press(screen.getByText('Continuer avec Apple'));

    expect(await screen.findByText('Crée ton profil')).toBeTruthy();
    expect(corpsApple()).toEqual({ jetonIdentite: 'apple-refuse', prenom: 'Ana' });
    const dernier = api.fetch.mock.calls.filter(
      ([url]) => typeof url === 'string' && url.endsWith('/auth/apple'),
    )[1];
    expect(JSON.parse(dernier?.[1]?.body as string)).toEqual({
      jetonIdentite: 'apple-nouveau',
      prenom: 'Ana',
    });
  });

  it('ne dit rien quand la fenêtre d’Apple est fermée, et n’appelle pas l’API', async () => {
    await continuerAvecApple(Object.assign(new Error('annulé'), { code: 'ERR_REQUEST_CANCELED' }));

    await waitFor(() => {
      expect(apple.options).not.toBeNull();
    });
    expect(screen.queryByRole('alert')).toBeNull();
    expect(corpsApple()).toBeUndefined();
  });

  it('signale un échec d’Apple ou un jeton absent', async () => {
    await continuerAvecApple({ identityToken: null });

    expect(await screen.findByText('Connexion Apple impossible. Réessaie.')).toBeTruthy();
    expect(corpsApple()).toBeUndefined();
  });
});

describe('Affichage selon la plateforme', () => {
  it('sur iOS, l’accueil montre Apple en premier, avant le lien e-mail', async () => {
    await renderRouter(routes, { initialUrl: '/' });

    expect(await screen.findByText('Continuer avec Apple')).toBeTruthy();
    expect(screen).toHavePathname('/bienvenue');
    const arbre = JSON.stringify(screen.toJSON());
    expect(arbre.indexOf('Continuer avec Apple')).toBeLessThan(
      arbre.indexOf('Continuer avec un e-mail'),
    );
  });

  it.each(['android', 'web'] as const)('pas de bouton Apple sur %s', async (plateforme) => {
    await render(<ConnexionApple plateforme={plateforme} />);
    await waitFor(() => {
      expect(screen.queryByText('Continuer avec Apple')).toBeNull();
    });
  });

  it('pas de bouton sur un iPhone où Apple n’est pas disponible', async () => {
    apple.disponible = false;
    await render(<ConnexionApple plateforme="ios" />);
    await waitFor(() => {
      expect(screen.queryByText('Continuer avec Apple')).toBeNull();
    });
  });
});
