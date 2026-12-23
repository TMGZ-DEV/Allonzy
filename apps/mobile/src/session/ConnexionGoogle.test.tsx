// Parcours « Continuer avec Google » sur les vraies routes, avec Google et l'API simulés.
import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { fireEvent, renderRouter, screen } from 'expo-router/testing-library';
import path from 'node:path';
import { Platform } from 'react-native';

import { type ApiSimulee, simulerApi } from '../test/apiSimulee';
import { ConnexionGoogle } from './ConnexionGoogle';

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

// Identifiants clients Google présents dans la configuration Expo (toutes plateformes).
jest.mock('expo-constants', () => {
  const reel = jest.requireActual<{ default: { expoConfig?: Record<string, unknown> } }>(
    'expo-constants',
  );
  const google = {
    iosClientId: '1-ios.apps.googleusercontent.com',
    androidClientId: '1-android.apps.googleusercontent.com',
    webClientId: '1-web.apps.googleusercontent.com',
  };
  const expoConfig = {
    ...reel.default.expoConfig,
    extra: { urlApi: 'http://api.test/api/v1', google },
  };
  return { __esModule: true, default: { ...reel.default, expoConfig } };
});

/** Réponse que la fenêtre Google rendra au prochain appui. */
const google: { reponse: Record<string, unknown> } = { reponse: { type: 'dismiss' } };

jest.mock('expo-auth-session/providers/google', () => ({
  discovery: { tokenEndpoint: 'https://oauth2.googleapis.com/token' },
  useIdTokenAuthRequest: () => [
    { clientId: '1-ios', redirectUri: 'retour:/', codeVerifier: 'v' },
    null,
    () => Promise.resolve(google.reponse),
  ],
}));

/** Échange du code (iOS, Android) : jeton rendu, ou échec de Google si null. */
const echange: { idToken: string | null } = { idToken: null };

jest.mock('expo-auth-session', () => ({
  exchangeCodeAsync: (requete: { code: string }) =>
    echange.idToken && requete.code === 'code-google'
      ? Promise.resolve({ idToken: echange.idToken })
      : Promise.reject(new Error('échange refusé')),
}));

jest.mock('expo-web-browser', () => ({ maybeCompleteAuthSession: () => ({ type: 'failed' }) }));

// La maquette dessine Apple et Google sans les brancher (#205) : le vrai bouton prend ici la place
// de l'écran de bienvenue, dans les vraies routes.
const dossier = path.join(__dirname, '..', 'app');
const routes = {
  appDir: dossier,
  overrides: { '(public)/bienvenue': () => <ConnexionGoogle /> },
};
let api: ApiSimulee;

beforeEach(() => {
  api = simulerApi();
  global.fetch = api.fetch;
});

async function continuerAvecGoogle(reponse: Record<string, unknown>) {
  google.reponse = reponse;
  await renderRouter(routes, { initialUrl: '/' });
  await fireEvent.press(await screen.findByText('Continuer avec Google'));
}

describe('Continuer avec Google', () => {
  it('au premier passage, ouvre la session puis la création du profil', async () => {
    await continuerAvecGoogle({ type: 'success', params: { id_token: 'google-nouveau' } });

    expect(await screen.findByText('Crée ton profil')).toBeTruthy();
    expect(screen).toHavePathname('/creer-profil');
    expect(api.appels()).toContain('/auth/google');
  });

  it('sur iOS et Android, échange le code contre le jeton avant de l’envoyer à l’API', async () => {
    echange.idToken = 'google-nouveau';
    await continuerAvecGoogle({ type: 'success', params: { code: 'code-google' } });

    expect(await screen.findByText('Crée ton profil')).toBeTruthy();
  });

  it('signale un échange de code raté sans rester en chargement', async () => {
    echange.idToken = null;
    await continuerAvecGoogle({ type: 'success', params: { code: 'code-google' } });

    expect(await screen.findByText('Connexion Google impossible. Réessaie.')).toBeTruthy();
    expect(api.appels()).not.toContain('/auth/google');
  });

  it('affiche le refus de l’API (e-mail déjà utilisé) et reste sur l’accueil', async () => {
    await continuerAvecGoogle({ type: 'success', params: { id_token: 'google-pris' } });

    expect(await screen.findByText('Un compte existe déjà avec cet e-mail.')).toBeTruthy();
    expect(screen).toHavePathname('/bienvenue');
  });

  it('ne dit rien quand la fenêtre Google est fermée, et n’appelle pas l’API', async () => {
    await continuerAvecGoogle({ type: 'dismiss' });

    expect(screen.getByText('Continuer avec Google')).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(api.appels()).not.toContain('/auth/google');
  });

  it('signale un échec de Google', async () => {
    await continuerAvecGoogle({ type: 'error', params: {} });

    expect(await screen.findByText('Connexion Google impossible. Réessaie.')).toBeTruthy();
  });
});

describe('Bouton Google', () => {
  it('dessine le bouton Google selon sa charte : logo, libellé Roboto Medium 14, hauteur 48', async () => {
    await renderRouter(routes, { initialUrl: '/' });

    const bouton = await screen.findByRole('button', { name: 'Continuer avec Google' });
    expect(bouton).toHaveStyle({ minHeight: 48, borderWidth: 1, backgroundColor: '#FFFFFF' });
    expect(screen.getByText('Continuer avec Google')).toHaveStyle({
      fontFamily: 'Roboto_500Medium',
      fontSize: 14,
      color: '#1F1F1F',
    });
    // Logo « G » officiel : quatre tracés aux couleurs de Google.
    expect(JSON.stringify(screen.toJSON()).match(/"RNSVGPath"/g)).toHaveLength(4);
  });
});

describe('Accueil sans session', () => {
  it.each(['ios', 'android'] as const)(
    'sur %s, montre Apple, Google puis l’e-mail ; Apple et Google annoncent « Bientôt disponible »',
    async (plateforme) => {
      jest.replaceProperty(Platform, 'OS', plateforme);
      await renderRouter(dossier, { initialUrl: '/' });

      await screen.findByRole('button', { name: 'Continuer avec Google' });
      const arbre = JSON.stringify(screen.toJSON());
      const places = ['Apple', 'Google', 'un e-mail'].map((m) =>
        arbre.indexOf(`Continuer avec ${m}`),
      );
      expect(places[0]).toBeGreaterThan(-1);
      expect(places).toEqual([...places].sort((x, y) => x - y));

      expect(screen.queryByRole('alert')).toBeNull();
      await fireEvent.press(screen.getByText('Continuer avec Apple'));
      expect(screen.getByRole('alert')).toHaveTextContent(/^Bientôt disponible/);
      expect(api.appels()).toEqual([]);
      expect(screen).toHavePathname('/bienvenue');
    },
  );
});
