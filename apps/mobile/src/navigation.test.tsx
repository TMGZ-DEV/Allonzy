import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import * as SecureStore from 'expo-secure-store';
import { fireEvent, renderRouter, screen } from 'expo-router/testing-library';
import path from 'node:path';

import { type ApiSimulee, simulerApi } from './test/apiSimulee';

// Trousseau simulé en mémoire.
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

// Les vraies routes de src/app, avec l'API simulée (non connecté au départ).
const routes = path.join(__dirname, 'app');
const CLE = 'allonzy.jetonRafraichissement';
const MOT_DE_PASSE = 'motdepasse-solide';
let api: ApiSimulee;

beforeEach(async () => {
  await SecureStore.deleteItemAsync(CLE);
  api = simulerApi();
  api.comptes.set('lea@exemple.fr', MOT_DE_PASSE);
  global.fetch = api.fetch;
});

async function remplir(email: string, motDePasse: string) {
  await fireEvent.changeText(await screen.findByLabelText('E-mail'), email);
  await fireEvent.changeText(screen.getByLabelText('Mot de passe'), motDePasse);
}

async function seConnecter() {
  await renderRouter(routes, { initialUrl: '/' });
  await remplir('lea@exemple.fr', MOT_DE_PASSE);
  await fireEvent.press(screen.getByText('Se connecter'));
  await screen.findByText('Mes groupes');
}

describe('Navigation', () => {
  it('renvoie à la connexion sans session, avec le nom et la version', async () => {
    await renderRouter(routes, { initialUrl: '/' });

    expect(await screen.findByText('Connexion')).toBeTruthy();
    expect(screen).toHavePathname('/connexion');
    expect(screen.getByText('Allonzy 0.1.0')).toBeTruthy();
  });

  it('protège aussi les écrans profonds du groupe', async () => {
    await renderRouter(routes, { initialUrl: '/groupes/exemple/depenses' });

    expect(await screen.findByText('Connexion')).toBeTruthy();
    expect(screen).toHavePathname('/connexion');
  });

  it('passe de la connexion à l’inscription et retour', async () => {
    await renderRouter(routes, { initialUrl: '/connexion' });

    await fireEvent.press(await screen.findByText('Créer un compte'));
    expect(await screen.findByText('Inscription')).toBeTruthy();
    expect(screen).toHavePathname('/inscription');

    await fireEvent.press(screen.getByText("J'ai déjà un compte"));
    expect(await screen.findByText('Connexion')).toBeTruthy();
  });

  it('mène à Mes groupes après connexion ou inscription', async () => {
    await seConnecter();
    expect(screen).toHavePathname('/');
  });

  it('mène aussi à Mes groupes après inscription', async () => {
    await renderRouter(routes, { initialUrl: '/inscription' });

    await remplir('  Nouveau@Exemple.fr ', 'un-mot-de-passe');
    await fireEvent.press(screen.getByText('Créer mon compte'));
    expect(await screen.findByText('Mes groupes')).toBeTruthy();
    expect(screen).toHavePathname('/');
    expect(api.comptes.get('nouveau@exemple.fr')).toBe('un-mot-de-passe');
    expect(await SecureStore.getItemAsync(CLE)).toBe('rafraichissement-1');
  });

  it('refuse un formulaire invalide sans appeler l’API', async () => {
    await renderRouter(routes, { initialUrl: '/inscription' });

    await remplir('pas-un-email', 'court');
    await fireEvent.press(screen.getByText('Créer mon compte'));
    expect(await screen.findByText('Adresse e-mail invalide')).toBeTruthy();
    expect(screen.getByText('Au moins 10 caractères')).toBeTruthy();
    expect(api.fetch).not.toHaveBeenCalled();
  });

  it('affiche l’erreur de connexion sans dire si l’e-mail existe', async () => {
    await renderRouter(routes, { initialUrl: '/connexion' });

    await remplir('lea@exemple.fr', 'pas-le-bon-mot');
    await fireEvent.press(screen.getByText('Se connecter'));
    expect(await screen.findByText('E-mail ou mot de passe incorrect.')).toBeTruthy();
    expect(screen).toHavePathname('/connexion');
  });

  it('reste vague si l’e-mail d’inscription a déjà un compte', async () => {
    await renderRouter(routes, { initialUrl: '/inscription' });

    await remplir('lea@exemple.fr', 'autre-mot-de-passe');
    await fireEvent.press(screen.getByText('Créer mon compte'));
    expect(await screen.findByText(/Impossible de créer ce compte/)).toBeTruthy();
  });

  it('rouvre la session stockée au démarrage', async () => {
    await SecureStore.setItemAsync(CLE, 'stocke');
    api.jetonsValides.add('stocke');

    await renderRouter(routes, { initialUrl: '/' });
    expect(await screen.findByText('Mes groupes')).toBeTruthy();
  });

  it('ouvre un groupe sur l’onglet Accueil et montre les cinq onglets', async () => {
    await seConnecter();

    await fireEvent.press(screen.getByText("Ouvrir un groupe d'exemple"));
    expect(await screen.findByText('Le résumé du voyage apparaîtra ici.')).toBeTruthy();
    expect(screen).toHavePathname('/groupes/exemple');
    for (const onglet of ['Accueil', 'Dépenses', 'Messages', 'Agenda', 'Plus']) {
      expect(screen.getAllByText(onglet).length).toBeGreaterThan(0);
    }

    await fireEvent.press(screen.getByText('Agenda'));
    expect(await screen.findByText('Le calendrier commun apparaîtra ici.')).toBeTruthy();
    expect(screen).toHavePathname('/groupes/exemple/agenda');
  });

  it('ramène à Mes groupes depuis l’Accueil du groupe', async () => {
    await seConnecter();
    await fireEvent.press(screen.getByText("Ouvrir un groupe d'exemple"));

    await fireEvent.press(await screen.findByText('‹ Mes groupes'));
    expect(await screen.findByText('Aucun groupe')).toBeTruthy();
    expect(screen).toHavePathname('/');
  });

  it('déconnecte depuis le profil et revient à la connexion', async () => {
    await seConnecter();

    await fireEvent.press(screen.getByText('Mon profil'));
    await fireEvent.press(await screen.findByText('Se déconnecter'));
    expect(await screen.findByText('Connexion')).toBeTruthy();
    expect(screen).toHavePathname('/connexion');
    expect(api.appels()).toContain('/auth/deconnexion');
    expect(await SecureStore.getItemAsync(CLE)).toBeNull();
  });
});
