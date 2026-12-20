import { describe, expect, it, jest } from '@jest/globals';

import { ID_MOI, simulerApi, stockageMemoire } from '../test/apiSimulee';
import { ClientApi, ErreurClientApi } from './client';

const URL = 'http://api.test/api/v1';

async function clientConnecte() {
  const api = simulerApi();
  api.comptes.set('a@b.fr', 'motdepasse-solide');
  const stockage = stockageMemoire();
  const client = new ClientApi(URL, stockage, api.fetch);
  await client.connecter({ email: 'a@b.fr', motDePasse: 'motdepasse-solide' });
  return { api, stockage, client };
}

describe('ClientApi', () => {
  it('ouvre la session avec un jeton Google et garde le jeton de rafraîchissement', async () => {
    const api = simulerApi();
    const stockage = stockageMemoire();
    const client = new ClientApi(URL, stockage, api.fetch);
    await client.connecterGoogle('google-nouveau');
    expect(stockage.valeur).toBe('rafraichissement-1');
    expect(JSON.parse(api.fetch.mock.calls[0]?.[1]?.body as string)).toEqual({
      jetonIdentite: 'google-nouveau',
    });
  });

  it('ouvre la session avec un jeton Apple et transmet le prénom', async () => {
    const api = simulerApi();
    const stockage = stockageMemoire();
    const client = new ClientApi(URL, stockage, api.fetch);
    await client.connecterApple('apple-nouveau', 'Ana');
    expect(stockage.valeur).toBe('rafraichissement-1');
    expect(JSON.parse(api.fetch.mock.calls[0]?.[1]?.body as string)).toEqual({
      jetonIdentite: 'apple-nouveau',
      prenom: 'Ana',
    });
  });

  it('rend l’erreur de l’API quand l’e-mail Google appartient déjà à un compte', async () => {
    const api = simulerApi();
    const stockage = stockageMemoire();
    const client = new ClientApi(URL, stockage, api.fetch);
    const echec = client.connecterGoogle('google-pris');
    await expect(echec).rejects.toBeInstanceOf(ErreurClientApi);
    await expect(echec).rejects.toMatchObject({ statut: 409, code: 'COMPTE_EXISTANT' });
    expect(stockage.valeur).toBeNull();
  });

  it('garde le jeton de rafraîchissement dans le stockage sécurisé à la connexion', async () => {
    const { stockage } = await clientConnecte();
    expect(stockage.valeur).toBe('rafraichissement-1');
  });

  it('renouvelle le jeton d’accès expiré puis rejoue la requête', async () => {
    const { api, stockage, client } = await clientConnecte();
    api.accesValides.clear(); // le jeton d'accès a expiré

    await expect(client.moi()).resolves.toMatchObject({ id: ID_MOI });
    expect(api.appels()).toEqual(['/auth/connexion', '/auth/moi', '/auth/rafraichir', '/auth/moi']);
    expect(stockage.valeur).toBe('rafraichissement-2');
  });

  it('ne lance qu’un renouvellement pour des requêtes simultanées', async () => {
    const { api, client } = await clientConnecte();
    api.accesValides.clear();

    await Promise.all([client.moi(), client.moi(), client.moi()]);
    expect(api.appels().filter((c) => c === '/auth/rafraichir')).toHaveLength(1);
  });

  it('signale la session perdue et efface le jeton si le renouvellement est refusé', async () => {
    const { api, stockage, client } = await clientConnecte();
    const perdue = jest.fn();
    client.quandSessionPerdue(perdue);
    api.accesValides.clear();
    api.jetonsValides.clear(); // jeton révoqué côté serveur

    await expect(client.moi()).rejects.toMatchObject({ statut: 401 });
    expect(perdue).toHaveBeenCalled();
    expect(stockage.valeur).toBeNull();
  });

  it('jeton temps réel : renouvelé sur demande, null et session perdue si refusé', async () => {
    const { api, client } = await clientConnecte();
    const perdue = jest.fn();
    client.quandSessionPerdue(perdue);

    expect(await client.jetonTempsReel()).toBe('acces-1');
    expect(await client.jetonTempsReel(true)).toBe('acces-2');
    api.jetonsValides.clear();
    expect(await client.jetonTempsReel(true)).toBeNull();
    expect(perdue).toHaveBeenCalledTimes(1);
  });

  it('un renouvellement en cours ne rouvre pas la session après la déconnexion', async () => {
    const { stockage, client } = await clientConnecte();
    const jeton = client.jetonTempsReel(true);
    await client.deconnecter();

    expect(await jeton).toBeNull();
    expect(stockage.valeur).toBeNull();
  });

  it('restaure la session au démarrage avec le jeton stocké', async () => {
    const api = simulerApi();
    api.jetonsValides.add('stocke');
    const client = new ClientApi(URL, stockageMemoire('stocke'), api.fetch);
    await expect(client.restaurer()).resolves.toBe(true);
    await expect(client.moi()).resolves.toMatchObject({ id: ID_MOI });
  });

  it('déconnexion : révoque le jeton côté serveur et l’efface localement', async () => {
    const { api, stockage, client } = await clientConnecte();
    await client.deconnecter();
    expect(api.appels()).toContain('/auth/deconnexion');
    expect(api.jetonsValides.size).toBe(0);
    expect(stockage.valeur).toBeNull();
  });

  it('déconnexion : retire le téléphone des notifications du compte (T11.0)', async () => {
    const { api, client } = await clientConnecte();
    await client.enregistrerAppareil('ExponentPushToken[abc]');
    expect(api.appareils.has('ExponentPushToken[abc]')).toBe(true);
    await client.deconnecter();
    expect(api.appareils.size).toBe(0);
    // Session suivante : le jeton n'est plus envoyé tant qu'il n'est pas réenregistré.
    await client.connecter({ email: 'a@b.fr', motDePasse: 'motdepasse-solide' });
    api.appareils.add('ExponentPushToken[abc]');
    await client.deconnecter();
    expect(api.appareils.has('ExponentPushToken[abc]')).toBe(true);
  });

  it('déconnexion : demande le retrait du téléphone même si son enregistrement a échoué', async () => {
    const { api, stockage } = await clientConnecte();
    const fetchFn: typeof fetch = (entree, init) =>
      (entree as string).endsWith('/notifications/appareil')
        ? Promise.reject(new TypeError('hors ligne'))
        : api.fetch(entree, init);
    const client = new ClientApi(URL, stockage, fetchFn);
    await client.restaurer();
    api.appareils.add('ExponentPushToken[ancien]');
    await expect(client.enregistrerAppareil('ExponentPushToken[ancien]')).rejects.toThrow();
    await client.deconnecter();
    expect(api.appareils.size).toBe(0);
  });

  it('renouvellement impossible faute de réseau : session et jeton conservés', async () => {
    const api = simulerApi();
    api.comptes.set('a@b.fr', 'motdepasse-solide');
    const stockage = stockageMemoire();
    let horsLigne = false;
    const client = new ClientApi(URL, stockage, (entree, init) =>
      horsLigne && (entree as string).endsWith('/auth/rafraichir')
        ? Promise.reject(new Error('Network request failed'))
        : api.fetch(entree, init),
    );
    await client.connecter({ email: 'a@b.fr', motDePasse: 'motdepasse-solide' });
    const perdue = jest.fn();
    client.quandSessionPerdue(perdue);
    api.accesValides.clear();
    horsLigne = true;

    await expect(client.moi()).rejects.toMatchObject({ code: 'RESEAU' });
    expect(perdue).not.toHaveBeenCalled();
    expect(stockage.valeur).toBe('rafraichissement-1');

    horsLigne = false;
    await expect(client.moi()).resolves.toMatchObject({ id: ID_MOI });
  });

  it('démarrage hors ligne : la session stockée est gardée', async () => {
    const client = new ClientApi(URL, stockageMemoire('stocke'), () =>
      Promise.reject(new Error('Network request failed')),
    );
    await expect(client.restaurer()).resolves.toBe(true);
  });

  it('démarrage avec un jeton révoqué : session fermée', async () => {
    const stockage = stockageMemoire('revoque');
    const client = new ClientApi(URL, stockage, simulerApi().fetch);
    await expect(client.restaurer()).resolves.toBe(false);
    expect(stockage.valeur).toBeNull();
  });

  it('transforme une panne réseau en erreur lisible', async () => {
    const client = new ClientApi(URL, stockageMemoire(), () =>
      Promise.reject(new Error('Network request failed')),
    );
    const echec = client.connecter({ email: 'a@b.fr', motDePasse: 'x' });
    await expect(echec).rejects.toBeInstanceOf(ErreurClientApi);
    await expect(echec).rejects.toMatchObject({ code: 'RESEAU' });
  });

  it('envoie sa version et prévient quand l’API exige une mise à jour', async () => {
    const fetchFn = jest.fn<typeof fetch>(() =>
      Promise.resolve(
        new Response(
          JSON.stringify({
            erreur: { code: 'MISE_A_JOUR_REQUISE', message: 'Mets l’app à jour.' },
          }),
          { status: 426 },
        ),
      ),
    );
    const client = new ClientApi(URL, stockageMemoire(), fetchFn, '0.1.0');
    const requise = jest.fn();
    client.quandMiseAJourRequise(requise);

    await expect(client.connecter({ email: 'a@b.fr', motDePasse: 'x' })).rejects.toMatchObject({
      statut: 426,
      code: 'MISE_A_JOUR_REQUISE',
    });
    expect(requise).toHaveBeenCalledTimes(1);
    const entetes = fetchFn.mock.calls[0]?.[1]?.headers as Record<string, string>;
    expect(entetes['X-Allonzy-Version']).toBe('0.1.0');
  });

  it('autre erreur : pas de demande de mise à jour', async () => {
    const { client } = await clientConnecte();
    const requise = jest.fn();
    client.quandMiseAJourRequise(requise);
    await expect(client.connecter({ email: 'a@b.fr', motDePasse: 'faux' })).rejects.toBeInstanceOf(
      ErreurClientApi,
    );
    expect(requise).not.toHaveBeenCalled();
  });
});
