// Conditions d'utilisation (T15.8) : lecture depuis l'accueil et le profil, acceptation à la
// création du compte et à chaque nouvelle version, sur les vraies routes avec l'API simulée.
import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import * as SecureStore from 'expo-secure-store';
import { fireEvent, renderRouter, screen } from 'expo-router/testing-library';
import path from 'node:path';

import { CONDITIONS_UTILISATION } from '@allonzy/shared';

import { type ApiSimulee, simulerApi } from '../test/apiSimulee';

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
const CLE = 'allonzy.jetonRafraichissement';
const MOT_DE_PASSE = 'motdepasse-solide';
const VERSION = CONDITIONS_UTILISATION.version;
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

async function seConnecter(ecranAttendu: string) {
  await renderRouter(routes, { initialUrl: '/' });
  await fireEvent.press(await screen.findByText('Continuer avec un e-mail'));
  await remplir('lea@exemple.fr', MOT_DE_PASSE);
  await fireEvent.press(screen.getByText('Se connecter'));
  await screen.findByText(ecranAttendu);
}

describe('lecture des conditions', () => {
  it('s’ouvrent depuis l’accueil, sans session, puis reviennent', async () => {
    await renderRouter(routes, { initialUrl: '/' });
    await fireEvent.press(await screen.findByRole('link', { name: 'Conditions d’utilisation' }));
    expect(screen).toHavePathname('/conditions');
    for (const { titre } of CONDITIONS_UTILISATION.sections) {
      expect(screen.getByRole('header', { name: titre })).toBeTruthy();
    }
    await fireEvent.press(screen.getByRole('button', { name: 'Retour' }));
    expect(await screen.findByText('Continuer avec un e-mail')).toBeTruthy();
  });

  it('s’ouvrent depuis « Mon profil »', async () => {
    await seConnecter('Mes groupes');
    await fireEvent.press(screen.getByRole('button', { name: 'Mon profil' }));
    await fireEvent.press(await screen.findByText('Textes légaux'));
    await fireEvent.press(await screen.findByText('Conditions d’utilisation'));
    expect(await screen.findByRole('header', { name: 'Résiliation' })).toBeTruthy();
    expect(screen).toHavePathname('/conditions');
  });
});

describe('acceptation', () => {
  it('est demandée à la création du compte, avant le profil', async () => {
    api.conditionsVersion = null;
    await renderRouter(routes, { initialUrl: '/inscription' });
    await remplir('nouveau@exemple.fr', 'un-mot-de-passe');
    await fireEvent.press(screen.getByText('Créer mon compte'));
    expect(await screen.findByText(/Avant de commencer/)).toBeTruthy();
    expect(screen).toHavePathname('/accepter-conditions');

    await fireEvent.press(screen.getByText('J’accepte les conditions'));
    expect(await screen.findByText('Crée ton profil')).toBeTruthy();
    expect(api.conditionsRecues).toEqual([VERSION]);
  });

  it('bloque l’accès aux autres écrans tant qu’elles ne sont pas acceptées', async () => {
    api.conditionsVersion = null;
    await seConnecter('J’accepte les conditions');
    expect(screen).toHavePathname('/accepter-conditions');
    expect(screen.queryByText('Mes groupes')).toBeNull();
  });

  it('est redemandée quand les conditions changent, puis mène à l’accueil', async () => {
    api.conditionsVersion = VERSION - 1;
    await seConnecter('J’accepte les conditions');
    expect(screen.getByText(/ont changé/)).toBeTruthy();
    await fireEvent.press(screen.getByText('J’accepte les conditions'));
    expect(await screen.findByText('Mes groupes')).toBeTruthy();
    expect(api.conditionsVersion).toBe(VERSION);
  });

  it('dit de mettre l’app à jour si sa version n’est plus en vigueur', async () => {
    api.conditionsVersion = null;
    await seConnecter('J’accepte les conditions');
    // L'API a une version plus récente que le texte embarqué dans l'app.
    const fetchSimule = api.fetch;
    global.fetch = (entree, init) =>
      (entree as string).endsWith('/profil/conditions')
        ? Promise.resolve({
            status: 409,
            ok: false,
            json: () =>
              Promise.resolve({
                erreur: { code: 'CONDITIONS_PERIMEES', message: 'x', idRequete: 't' },
              }),
          } as Response)
        : fetchSimule(entree, init);
    await fireEvent.press(screen.getByText('J’accepte les conditions'));
    expect(await screen.findByRole('alert')).toHaveTextContent(/mets l’app à jour/);
    expect(screen).toHavePathname('/accepter-conditions');
  });

  it('refuser déconnecte', async () => {
    api.conditionsVersion = null;
    await seConnecter('J’accepte les conditions');
    await fireEvent.press(screen.getByText('Refuser et se déconnecter'));
    expect(await screen.findByText('Continuer avec un e-mail')).toBeTruthy();
    expect(api.conditionsRecues).toEqual([]);
  });
});
