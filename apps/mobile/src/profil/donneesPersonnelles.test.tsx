// Données personnelles (T15.7) : politique de confidentialité, export et suppression d'un compte
// relié à Apple, sur les vraies routes avec l'API simulée.
import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import * as SecureStore from 'expo-secure-store';
import { fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';
import path from 'node:path';
import { Platform } from 'react-native';

import { POLITIQUE_CONFIDENTIALITE } from '@allonzy/shared';

import { type ApiSimulee, simulerApi } from '../test/apiSimulee';
import { confirmer } from '../test/gestes';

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

/** Fenêtre d'Apple simulée : réponse rendue, ou erreur (annulation). */
const apple: { resultat: unknown; options: unknown } = { resultat: null, options: null };

jest.mock('expo-apple-authentication', () => ({
  isAvailableAsync: () => Promise.resolve(true),
  signInAsync: (options: unknown) => {
    apple.options = options;
    return apple.resultat instanceof Error
      ? Promise.reject(apple.resultat)
      : Promise.resolve(apple.resultat);
  },
  AppleAuthenticationScope: { FULL_NAME: 0, EMAIL: 1 },
  AppleAuthenticationButtonType: { CONTINUE: 1 },
  AppleAuthenticationButtonStyle: { WHITE: 0, BLACK: 2 },
  AppleAuthenticationButton: () => null,
}));

/** Fichiers écrits (nom et contenu) et mockPartages demandés. */
const mockFichiers = new Map<string, string>();
const mockPartages: { uri: string; options: unknown }[] = [];

jest.mock('expo-file-system', () => ({
  Paths: { cache: 'file:///cache' },
  File: class {
    readonly uri: string;
    constructor(dossier: string, nom: string) {
      this.uri = `${dossier}/${nom}`;
    }
    create() {
      mockFichiers.set(this.uri, '');
    }
    write(contenu: string) {
      mockFichiers.set(this.uri, contenu);
      return Promise.resolve();
    }
  },
}));

jest.mock('expo-sharing', () => ({
  isAvailableAsync: () => Promise.resolve(true),
  shareAsync: (uri: string, options: unknown) => {
    mockPartages.push({ uri, options });
    return Promise.resolve();
  },
}));

const routes = path.join(__dirname, '..', 'app');
const CLE = 'allonzy.jetonRafraichissement';
const MOT_DE_PASSE = 'motdepasse-solide';
let api: ApiSimulee;

beforeEach(async () => {
  await SecureStore.deleteItemAsync(CLE);
  api = simulerApi();
  api.comptes.set('lea@exemple.fr', MOT_DE_PASSE);
  global.fetch = api.fetch;
  apple.resultat = { identityToken: 'jeton.apple', authorizationCode: 'code-apple' };
  apple.options = null;
  mockFichiers.clear();
  mockPartages.length = 0;
  Platform.OS = 'ios';
});

async function surProfil() {
  await renderRouter(routes, { initialUrl: '/' });
  await fireEvent.press(await screen.findByText('Continuer avec un e-mail'));
  await fireEvent.changeText(await screen.findByLabelText('E-mail'), 'lea@exemple.fr');
  await fireEvent.changeText(screen.getByLabelText('Mot de passe'), MOT_DE_PASSE);
  await fireEvent.press(screen.getByText('Se connecter'));
  await fireEvent.press(await screen.findByRole('button', { name: 'Mon profil' }));
  expect(await screen.findByText('@lea')).toBeTruthy();
}

describe('politique de confidentialité', () => {
  it('s’ouvre depuis l’accueil, sans session, puis revient', async () => {
    await renderRouter(routes, { initialUrl: '/' });
    await fireEvent.press(await screen.findByRole('link', { name: 'Confidentialité' }));
    expect(screen).toHavePathname('/confidentialite');
    for (const { titre } of POLITIQUE_CONFIDENTIALITE.sections) {
      expect(screen.getByRole('header', { name: titre })).toBeTruthy();
    }
    await fireEvent.press(screen.getByRole('button', { name: 'Retour' }));
    expect(await screen.findByText('Continuer avec un e-mail')).toBeTruthy();
  });

  it('s’ouvre depuis « Mon profil »', async () => {
    await surProfil();
    await fireEvent.press(screen.getByText('Textes légaux'));
    await fireEvent.press(await screen.findByText('Politique de confidentialité'));
    expect(await screen.findByText('Tes droits')).toBeTruthy();
    expect(screen).toHavePathname('/confidentialite');
  });
});

describe('export de mes données', () => {
  it('écrit le fichier JSON de l’API et le propose à la feuille de partage', async () => {
    await surProfil();
    await fireEvent.press(screen.getByText('Exporter mes données'));
    await waitFor(() => {
      expect(mockPartages).toHaveLength(1);
    });
    const uri = 'file:///cache/allonzy-mes-donnees.json';
    expect(mockPartages[0]).toEqual({
      uri,
      options: expect.objectContaining({ mimeType: 'application/json' }) as unknown,
    });
    const donnees = JSON.parse(mockFichiers.get(uri) ?? '{}') as { compte?: { pseudo: string } };
    expect(donnees.compte?.pseudo).toBe('lea');
    expect(api.appels()).toContain('/profil/export');
  });
});

describe('suppression d’un compte relié à Apple', () => {
  async function supprimer() {
    api.compteApple = true;
    await surProfil();
    await fireEvent.press(screen.getByText('Supprimer mon compte'));
    await confirmer('Supprimer');
  }

  it('sur iOS, demande une connexion Apple puis supprime en révoquant l’accès', async () => {
    await supprimer();
    expect(await screen.findByText('Continuer avec un e-mail')).toBeTruthy();
    expect(apple.options).toEqual({ requestedScopes: [] });
    expect(api.corpsSuppression).toEqual([
      {},
      { apple: { jetonIdentite: 'jeton.apple', codeAutorisation: 'code-apple' } },
    ]);
    expect(api.comptesSupprimes).toBe(1);
  });

  it('sur Android, supprime sans révocation Apple', async () => {
    Platform.OS = 'android';
    await supprimer();
    expect(await screen.findByText('Continuer avec un e-mail')).toBeTruthy();
    expect(apple.options).toBeNull();
    expect(api.corpsSuppression).toEqual([{}, { sansRevocationApple: true }]);
  });

  it('fenêtre d’Apple fermée : le compte reste, sans message d’erreur', async () => {
    apple.resultat = Object.assign(new Error('annulé'), { code: 'ERR_REQUEST_CANCELED' });
    await supprimer();
    await waitFor(() => {
      expect(apple.options).not.toBeNull();
    });
    await waitFor(() => {
      expect(screen.queryByText('Supprimer ton compte ?')).toBeNull();
    });
    expect(screen).toHavePathname('/profil');
    expect(screen.queryByRole('alert')).toBeNull();
    expect(api.comptesSupprimes).toBe(0);
  });
});
