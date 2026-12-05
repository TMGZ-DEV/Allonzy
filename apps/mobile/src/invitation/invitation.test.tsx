// Parcours d'un lien d'invitation, avec et sans compte (vraies routes, API simulée).
import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import * as SecureStore from 'expo-secure-store';
import { fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';
import path from 'node:path';

import { type ApiSimulee, simulerApi } from '../test/apiSimulee';
import { invitationEnAttente } from './attente';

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

const routes = path.join(__dirname, '..', 'app');
const CLE_JETON = 'allonzy.jetonRafraichissement';
const CLE_INVITATION = 'allonzy.invitationEnAttente';
const CODE = 'abcdefghijklmnopqrstuv';
const MOT_DE_PASSE = 'motdepasse-solide';
let api: ApiSimulee;

beforeEach(async () => {
  await SecureStore.deleteItemAsync(CLE_JETON);
  await invitationEnAttente.oublier();
  api = simulerApi();
  api.comptes.set('lea@exemple.fr', MOT_DE_PASSE);
  api.invitations.set(CODE, { groupeId: 'groupe-1' });
  global.fetch = api.fetch;
});

async function remplir(email: string, motDePasse: string) {
  await fireEvent.changeText(await screen.findByLabelText('E-mail'), email);
  await fireEvent.changeText(screen.getByLabelText('Mot de passe'), motDePasse);
}

/** Ouvre une session (jeton de rafraîchissement stocké) avant d'ouvrir le lien. */
async function sessionOuverte() {
  await SecureStore.setItemAsync(CLE_JETON, 'rafraichissement-0');
  api.jetonsValides.add('rafraichissement-0');
}

const acceptations = () => api.appels().filter((c) => c.startsWith('/invitations/'));

describe('Lien d’invitation', () => {
  it('avec un compte : rejoint le groupe et l’ouvre', async () => {
    await sessionOuverte();
    await renderRouter(routes, { initialUrl: `/invitation/${CODE}` });

    expect(await screen.findByText("Rien pour l'instant")).toBeTruthy();
    expect(screen).toHavePathname('/groupes/groupe-1');
    expect(acceptations()).toEqual([`/invitations/${CODE}/accepter`]);
    expect(await SecureStore.getItemAsync(CLE_INVITATION)).toBeNull();
  });

  it('sans compte : garde le code pendant l’inscription et le profil, puis rejoint le groupe', async () => {
    await renderRouter(routes, { initialUrl: `/invitation/${CODE}` });

    expect(await screen.findByText('Continuer avec un e-mail')).toBeTruthy();
    expect(await SecureStore.getItemAsync(CLE_INVITATION)).toBe(CODE);
    expect(acceptations()).toEqual([]);

    await fireEvent.press(screen.getByText('Continuer avec un e-mail'));
    await screen.findByText('Connexion');
    await fireEvent.press(screen.getByText('Créer un compte'));
    await remplir('nouveau@exemple.fr', MOT_DE_PASSE);
    await fireEvent.press(screen.getByText('Créer mon compte'));
    expect(await screen.findByText('Crée ton profil')).toBeTruthy();
    expect(acceptations()).toEqual([]);

    await fireEvent.changeText(screen.getByLabelText('Pseudo'), 'nouveau');
    await fireEvent.press(screen.getByText('Enregistrer mon profil'));

    expect(await screen.findByText("Rien pour l'instant")).toBeTruthy();
    expect(screen).toHavePathname('/groupes/groupe-1');
    expect(acceptations()).toEqual([`/invitations/${CODE}/accepter`]);
    expect(await SecureStore.getItemAsync(CLE_INVITATION)).toBeNull();
  });

  it('sans session mais avec un compte : rejoint le groupe après la connexion', async () => {
    await renderRouter(routes, { initialUrl: `/invitation/${CODE}` });
    await fireEvent.press(await screen.findByText('Continuer avec un e-mail'));
    await remplir('lea@exemple.fr', MOT_DE_PASSE);
    await fireEvent.press(await screen.findByText('Se connecter'));

    expect(await screen.findByText("Rien pour l'instant")).toBeTruthy();
    expect(screen).toHavePathname('/groupes/groupe-1');
  });

  it('lien expiré : message clair de l’API, code oublié, retour possible à mes groupes', async () => {
    api.invitations.set(CODE, [
      410,
      'INVITATION_EXPIREE',
      'Ce lien d’invitation a expiré (7 jours). Demande un nouveau lien à l’administrateur du groupe.',
    ]);
    await sessionOuverte();
    await renderRouter(routes, { initialUrl: `/invitation/${CODE}` });

    expect(await screen.findByText(/a expiré \(7 jours\)/)).toBeTruthy();
    expect(screen.queryByText('Réessayer')).toBeNull();
    await waitFor(async () => {
      expect(await SecureStore.getItemAsync(CLE_INVITATION)).toBeNull();
    });

    await fireEvent.press(screen.getByText('Aller à mes groupes'));
    expect(await screen.findByText('Mes groupes')).toBeTruthy();
    expect(acceptations()).toHaveLength(1);
  });

  it('lien régénéré : message clair de l’API, sans « Réessayer »', async () => {
    api.invitations.set(CODE, [
      410,
      'INVITATION_REGENEREE',
      'Ce lien d’invitation a été remplacé par un nouveau. Demande le dernier lien à l’administrateur du groupe.',
    ]);
    await sessionOuverte();
    await renderRouter(routes, { initialUrl: `/invitation/${CODE}` });

    expect(await screen.findByText(/a été remplacé par un nouveau/)).toBeTruthy();
    expect(screen.queryByText('Réessayer')).toBeNull();
    expect(screen.getByText('Aller à mes groupes')).toBeTruthy();
  });

  it('lien mal formé : refusé sans appel à l’API', async () => {
    await sessionOuverte();
    await renderRouter(routes, { initialUrl: '/invitation/pas-un-code' });

    expect(await screen.findByText(/lien d’invitation est invalide/)).toBeTruthy();
    expect(acceptations()).toEqual([]);
  });

  it('la déconnexion oublie l’invitation gardée (pas de reprise par le compte suivant)', async () => {
    api.profil = null;
    await sessionOuverte();
    await renderRouter(routes, { initialUrl: `/invitation/${CODE}` });
    expect(await screen.findByText('Crée ton profil')).toBeTruthy();
    expect(await SecureStore.getItemAsync(CLE_INVITATION)).toBe(CODE);

    await fireEvent.press(screen.getByText('Se déconnecter'));
    expect(await screen.findByText('Continuer avec un e-mail')).toBeTruthy();
    expect(await SecureStore.getItemAsync(CLE_INVITATION)).toBeNull();
  });

  it('erreur réseau : « Réessayer » relance, « Aller à mes groupes » abandonne sans boucler', async () => {
    api.invitations.set(CODE, [503, 'INDISPONIBLE', 'Service indisponible.']);
    await sessionOuverte();
    await renderRouter(routes, { initialUrl: `/invitation/${CODE}` });

    expect(await screen.findByText('Service indisponible.')).toBeTruthy();
    expect(await SecureStore.getItemAsync(CLE_INVITATION)).toBeNull();
    await invitationEnAttente.garder(CODE);
    await fireEvent.press(screen.getByText('Réessayer'));
    await waitFor(() => {
      expect(acceptations()).toHaveLength(2);
    });

    await fireEvent.press(await screen.findByText('Aller à mes groupes'));
    expect(await screen.findByText('Mes groupes')).toBeTruthy();
    expect(screen).toHavePathname('/');
    expect(await SecureStore.getItemAsync(CLE_INVITATION)).toBeNull();
  });
});
