import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import { CENTRES_INTERET } from '@allonzy/shared';
import * as SecureStore from 'expo-secure-store';
import { router } from 'expo-router';
import { act, fireEvent, renderRouter, screen } from 'expo-router/testing-library';
import path from 'node:path';

import { choisirTriGalerie, TRI_GALERIE_PAR_DEFAUT, triGalerie } from './galerie/tri';
import { type ApiSimulee, simulerApi } from './test/apiSimulee';
import { confirmer } from './test/gestes';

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

/** Groupe dont Léa est membre, ouvert par les tests de navigation dans un groupe. */
const GROUPE_EXEMPLE = {
  id: 'exemple',
  nom: 'Lisbonne entre potes',
  paysCode: 'PT',
  ville: 'Lisbonne',
  dateDebut: '2099-04-12',
  dateFin: '2099-04-19',
  devise: 'EUR',
};

async function remplir(email: string, motDePasse: string) {
  await fireEvent.changeText(await screen.findByLabelText('E-mail'), email);
  await fireEvent.changeText(screen.getByLabelText('Mot de passe'), motDePasse);
}

async function seConnecter(ecranAttendu = 'Mes groupes') {
  await renderRouter(routes, { initialUrl: '/' });
  await fireEvent.press(await screen.findByText('Continuer avec un e-mail'));
  await remplir('lea@exemple.fr', MOT_DE_PASSE);
  await fireEvent.press(screen.getByText('Se connecter'));
  await screen.findByText(ecranAttendu);
}

describe('Navigation', () => {
  it('bloque l’app sur « Mise à jour nécessaire » quand l’API refuse sa version', async () => {
    const versionEnvoyee: (string | undefined)[] = [];
    global.fetch = jest.fn<typeof fetch>((_entree, init) => {
      versionEnvoyee.push((init?.headers as Record<string, string>)['X-Allonzy-Version']);
      return Promise.resolve(
        new Response(
          JSON.stringify({
            erreur: { code: 'MISE_A_JOUR_REQUISE', message: 'Mets l’app à jour.' },
          }),
          { status: 426 },
        ),
      );
    });
    await renderRouter(routes, { initialUrl: '/' });
    await fireEvent.press(await screen.findByText('Continuer avec un e-mail'));
    await remplir('lea@exemple.fr', MOT_DE_PASSE);
    await fireEvent.press(screen.getByText('Se connecter'));

    expect(await screen.findByText('Mise à jour nécessaire')).toBeTruthy();
    expect(screen.queryByText('Se connecter')).toBeNull();
    expect(versionEnvoyee).toEqual(['0.2.0']);
  });

  it('renvoie à l’accueil sans session, avec le nom de l’app', async () => {
    await renderRouter(routes, { initialUrl: '/' });

    expect(await screen.findByText('Continuer avec un e-mail')).toBeTruthy();
    expect(screen).toHavePathname('/bienvenue');
    expect(screen.getByRole('header', { name: 'Allonzy' })).toBeTruthy();
  });

  it('ouvre la connexion par e-mail depuis le lien de l’accueil, et y revient', async () => {
    await renderRouter(routes, { initialUrl: '/' });

    await fireEvent.press(await screen.findByRole('link', { name: 'Continuer avec un e-mail' }));
    expect(await screen.findByText('Connexion')).toBeTruthy();
    expect(screen).toHavePathname('/connexion');

    await fireEvent.press(screen.getByText('Autres moyens de connexion'));
    expect(await screen.findByText('Continuer avec un e-mail')).toBeTruthy();
    expect(screen).toHavePathname('/bienvenue');
  });

  it('protège aussi les écrans profonds du groupe', async () => {
    await renderRouter(routes, { initialUrl: '/groupes/exemple/depenses' });

    expect(await screen.findByText('Continuer avec un e-mail')).toBeTruthy();
    expect(screen).toHavePathname('/bienvenue');
  });

  it('revient à l’accueil depuis une connexion ouverte par lien direct', async () => {
    await renderRouter(routes, { initialUrl: '/connexion' });

    await fireEvent.press(await screen.findByText('Autres moyens de connexion'));
    expect(await screen.findByText('Continuer avec un e-mail')).toBeTruthy();
    expect(screen).toHavePathname('/bienvenue');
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

  it('mène à la création du profil après inscription', async () => {
    await renderRouter(routes, { initialUrl: '/inscription' });

    await remplir('  Nouveau@Exemple.fr ', 'un-mot-de-passe');
    await fireEvent.press(screen.getByText('Créer mon compte'));
    expect(await screen.findByText('Crée ton profil')).toBeTruthy();
    expect(screen).toHavePathname('/creer-profil');
    expect(api.comptes.get('nouveau@exemple.fr')).toBe('un-mot-de-passe');
    expect(await SecureStore.getItemAsync(CLE)).toBe('rafraichissement-1');
  });

  describe('création du profil', () => {
    async function surCreation() {
      api.profil = null;
      await seConnecter('Crée ton profil');
    }

    it('ramène à la création tant que le profil n’existe pas', async () => {
      api.profil = null;
      await SecureStore.setItemAsync(CLE, 'stocke');
      api.jetonsValides.add('stocke');
      await renderRouter(routes, { initialUrl: '/groupes/exemple' });
      expect(await screen.findByText('Crée ton profil')).toBeTruthy();
      expect(screen).toHavePathname('/creer-profil');
    });

    it('enregistre le profil puis l’affiche, avec retour à Mes groupes', async () => {
      await surCreation();
      await fireEvent.changeText(screen.getByLabelText('Pseudo'), '  Zoé-Martin ');
      await fireEvent.changeText(screen.getByLabelText('Prénom (facultatif)'), 'Zoé');
      await fireEvent.changeText(screen.getByLabelText('Bio (facultatif)'), 'Toujours partante.');
      await fireEvent.press(screen.getByText('Enregistrer mon profil'));

      expect(await screen.findByText('@Zoé-Martin')).toBeTruthy();
      expect(screen).toHavePathname('/profil');
      expect(screen.getByRole('header', { name: 'Zoé' })).toBeTruthy();
      expect(screen.getByText('Toujours partante.')).toBeTruthy();
      expect(api.profil).toEqual({
        pseudo: 'Zoé-Martin',
        prenom: 'Zoé',
        bio: 'Toujours partante.',
        centresInteret: [],
        paysVisites: 0,
        voyages: 0,
      });

      await act(() => {
        router.back();
      });
      expect(await screen.findByText("Aucun voyage pour l'instant")).toBeTruthy();
    });

    it('accepte le seul pseudo, prénom et bio étant facultatifs', async () => {
      await surCreation();
      await fireEvent.changeText(screen.getByLabelText('Pseudo'), 'zoe_42');
      await fireEvent.press(screen.getByText('Enregistrer mon profil'));
      // Sans prénom, le pseudo sert de titre.
      expect(await screen.findByRole('header', { name: 'zoe_42' })).toBeTruthy();
      expect(api.profil).toEqual({
        pseudo: 'zoe_42',
        prenom: null,
        bio: null,
        centresInteret: [],
        paysVisites: 0,
        voyages: 0,
      });
    });

    it('permet de se déconnecter depuis la création', async () => {
      await surCreation();
      await fireEvent.press(screen.getByText('Se déconnecter'));
      expect(await screen.findByText('Continuer avec un e-mail')).toBeTruthy();
    });

    it('propose un nouvel essai si l’utilisateur ne peut pas être lu', async () => {
      api.profil = null;
      const normal = api.fetch.getMockImplementation();
      let panne = true;
      api.fetch.mockImplementation((entree, init) =>
        panne && (entree as string).endsWith('/auth/moi')
          ? Promise.reject(new Error('hors ligne'))
          : (normal?.(entree, init) ?? Promise.reject(new Error('sans simulation'))),
      );
      await seConnecter('Connexion au serveur impossible. Réessaie.');
      expect(screen.queryByText('Mes groupes')).toBeNull();

      panne = false;
      await fireEvent.press(screen.getByText('Réessayer'));
      expect(await screen.findByText('Crée ton profil')).toBeTruthy();
    });

    it('valide les champs avant l’envoi', async () => {
      await surCreation();
      const appelsAvant = api.appels().length;
      await fireEvent.changeText(screen.getByLabelText('Pseudo'), 'zo');
      await fireEvent.press(screen.getByText('Enregistrer mon profil'));
      expect(await screen.findByText('Au moins 3 caractères')).toBeTruthy();

      await fireEvent.changeText(screen.getByLabelText('Pseudo'), 'zoé martin');
      await fireEvent.press(screen.getByText('Enregistrer mon profil'));
      expect(await screen.findByText('Lettres, chiffres, « - » et « _ » seulement')).toBeTruthy();
      expect(api.appels().length).toBe(appelsAvant);
    });

    it('affiche un message clair si le pseudo est déjà pris', async () => {
      api.pseudosPris.add('zoe');
      await surCreation();
      await fireEvent.changeText(screen.getByLabelText('Pseudo'), 'Zoe');
      await fireEvent.press(screen.getByText('Enregistrer mon profil'));
      expect(await screen.findByText('Ce pseudo est déjà pris, choisis-en un autre.')).toBeTruthy();
      expect(screen).toHavePathname('/creer-profil');
    });
  });

  it('demande un lien de mot de passe oublié depuis la connexion, et y revient', async () => {
    await renderRouter(routes, { initialUrl: '/connexion' });
    await fireEvent.press(await screen.findByText('Mot de passe oublié ?'));
    expect(screen).toHavePathname('/mot-de-passe-oublie');
    await fireEvent.press(screen.getByText('Recevoir un lien'));
    expect(await screen.findByText('Adresse e-mail invalide')).toBeTruthy();
    expect(api.fetch).not.toHaveBeenCalled();
    await fireEvent.changeText(screen.getByLabelText('E-mail'), 'inconnu@exemple.fr');
    await fireEvent.press(screen.getByText('Recevoir un lien'));
    expect(await screen.findByText(/Si un compte existe avec cet e-mail/)).toBeTruthy();
    expect(api.appels()).toContain('/auth/mot-de-passe-oublie');
    await fireEvent.press(screen.getByText('Retour à la connexion'));
    expect(screen).toHavePathname('/connexion');
  });

  it('affiche l’erreur de l’API quand trop de liens sont demandés', async () => {
    const normal = api.fetch.getMockImplementation();
    api.fetch.mockImplementation((entree, init) =>
      (entree as string).endsWith('/auth/mot-de-passe-oublie')
        ? Promise.resolve(
            new Response(
              JSON.stringify({
                erreur: {
                  code: 'TROP_DE_TENTATIVES',
                  message: 'Trop de tentatives, réessaie dans quelques minutes.',
                },
              }),
              { status: 429, headers: { 'Content-Type': 'application/json' } },
            ),
          )
        : (normal?.(entree, init) ?? Promise.reject(new Error('sans simulation'))),
    );
    await renderRouter(routes, { initialUrl: '/mot-de-passe-oublie' });
    await fireEvent.changeText(await screen.findByLabelText('E-mail'), 'lea@exemple.fr');
    await fireEvent.press(screen.getByText('Recevoir un lien'));
    expect(
      await screen.findByText('Trop de tentatives, réessaie dans quelques minutes.'),
    ).toBeTruthy();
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
    api.groupes.push(GROUPE_EXEMPLE);
    await seConnecter();

    await fireEvent.press(await screen.findByText('Lisbonne entre potes'));
    expect(await screen.findByText('Prochaine activité')).toBeTruthy();
    expect(screen).toHavePathname('/groupes/exemple');
    for (const onglet of ['Accueil', 'Dépenses', 'Messages', 'Agenda', 'Plus']) {
      expect(screen.getAllByText(onglet).length).toBeGreaterThan(0);
    }

    await fireEvent.press(screen.getByText('Agenda'));
    expect(await screen.findByRole('tab', { name: 'Propositions' })).toBeTruthy();
    expect(screen).toHavePathname('/groupes/exemple/agenda');
  });

  it('ramène à Mes groupes depuis l’Accueil du groupe', async () => {
    api.groupes.push(GROUPE_EXEMPLE);
    await seConnecter();
    await fireEvent.press(await screen.findByText('Lisbonne entre potes'));

    await fireEvent.press(await screen.findByRole('button', { name: 'Mes groupes' }));
    expect(await screen.findByText('Lisbonne entre potes')).toBeTruthy();
    expect(screen).toHavePathname('/');
  });

  describe('Mes groupes', () => {
    const groupe = (id: string, nom: string, dateDebut: string, dateFin: string, ville = '') => ({
      ...GROUPE_EXEMPLE,
      id,
      nom,
      ville: ville || null,
      paysCode: 'FR',
      dateDebut,
      dateFin,
    });

    beforeEach(() => {
      jest.useFakeTimers({
        now: new Date(2026, 11, 19, 10),
        doNotFake: ['nextTick', 'setImmediate'],
      });
    });
    afterEach(() => {
      jest.useRealTimers();
    });

    it('liste mes groupes : à venir et en cours en haut, terminés en bas', async () => {
      api.groupes.push(
        groupe('bzh', 'Road trip Bretagne', '2026-08-03', '2026-08-10'),
        groupe('ski', 'Week-end ski', '2027-01-15', '2027-01-17', 'Les Arcs'),
        groupe('noel', 'Noël en famille', '2026-12-18', '2026-12-26', 'Lyon'),
      );
      await seConnecter();

      expect(await screen.findByText('Week-end ski')).toBeTruthy();
      expect(screen.getByText('Les Arcs, France')).toBeTruthy();
      expect(screen.getByText('15 – 17 janv. 2027')).toBeTruthy();
      expect(screen.getByText('Lyon, France')).toBeTruthy();
      expect(screen.getByText('18 – 26 déc. 2026')).toBeTruthy();
      // Voyage terminé : son mois suffit. Tampon : seulement sur le prochain voyage.
      expect(screen.getByText('Août 2026')).toBeTruthy();
      expect(screen.getByText(/^LYON /, { includeHiddenElements: true })).toBeTruthy();
      expect(screen.queryByText(/^ARCS /, { includeHiddenElements: true })).toBeNull();
      const ordre = screen
        .getAllByText(
          /^(À venir et en cours|Terminés|Noël en famille|Week-end ski|Road trip Bretagne)$/,
        )
        .map((el) => el.props.children as string);
      expect(ordre).toEqual([
        'À venir et en cours',
        'Noël en famille',
        'Week-end ski',
        'Terminés',
        'Road trip Bretagne',
      ]);

      await fireEvent.press(screen.getByText('Week-end ski'));
      expect(await screen.findByText('Prochaine activité')).toBeTruthy();
      expect(screen).toHavePathname('/groupes/ski');
    });

    it('cherche dans les voyages terminés, par nom, lieu ou année', async () => {
      api.groupes.push(
        groupe('bzh', 'Road trip Bretagne', '2026-08-03', '2026-08-10'),
        groupe('ski', 'Week-end ski', '2027-01-15', '2027-01-17', 'Les Arcs'),
        groupe('velo', 'Annecy à vélo', '2024-09-13', '2024-09-15', 'Annecy'),
      );
      await seConnecter();
      expect(await screen.findByRole('button', { name: 'Créer un groupe' })).toBeTruthy();

      await fireEvent.press(
        await screen.findByRole('button', { name: 'Chercher dans les voyages terminés' }),
      );
      expect(screen.queryByText('Créer un groupe')).toBeNull();
      const champ = screen.getByLabelText('Chercher un voyage');
      await fireEvent.changeText(champ, 'velo 2024');
      expect(screen.getByText('Annecy à vélo')).toBeTruthy();
      expect(screen.queryByText('Road trip Bretagne')).toBeNull();
      // Les voyages à venir restent affichés.
      expect(screen.getByText('Week-end ski')).toBeTruthy();
      await fireEvent.changeText(champ, 'tokyo');
      expect(screen.getByText('Aucun voyage trouvé')).toBeTruthy();

      await fireEvent.press(screen.getByRole('button', { name: 'Fermer la recherche' }));
      expect(screen.getByText('Road trip Bretagne')).toBeTruthy();
      expect(screen.getByText('Créer un groupe')).toBeTruthy();
    });

    it('sans groupe, invite à créer un groupe ou à rejoindre par lien', async () => {
      await seConnecter();

      expect(await screen.findByText("Aucun voyage pour l'instant")).toBeTruthy();
      expect(
        screen.getByText("Crée un groupe ou rejoins tes amis en ouvrant leur lien d'invitation."),
      ).toBeTruthy();
      expect(screen.queryByText('Terminés')).toBeNull();
      await fireEvent.press(screen.getByText('Créer un groupe'));
      expect(await screen.findByText('Nouveau groupe')).toBeTruthy();
    });
  });

  it('déconnecte depuis le profil et revient à l’accueil', async () => {
    await seConnecter();
    // T07.7 : le tri de la galerie ne dure que le temps de la session.
    choisirTriGalerie({ tri: 'auteur', ordre: 'asc' });

    await fireEvent.press(screen.getByRole('button', { name: 'Mon profil' }));
    expect(await screen.findByText('@lea')).toBeTruthy();
    expect(screen.getByRole('header', { name: 'Léa' })).toBeTruthy();
    await fireEvent.press(screen.getByText('Se déconnecter'));
    expect(await screen.findByText('Continuer avec un e-mail')).toBeTruthy();
    expect(screen).toHavePathname('/bienvenue');
    expect(api.appels()).toContain('/auth/deconnexion');
    expect(await SecureStore.getItemAsync(CLE)).toBeNull();
    expect(triGalerie()).toEqual(TRI_GALERIE_PAR_DEFAUT);
  });

  describe('suppression du compte', () => {
    async function surConfirmation() {
      await seConnecter();
      await fireEvent.press(screen.getByRole('button', { name: 'Mon profil' }));
      expect(await screen.findByText('@lea')).toBeTruthy();
      await fireEvent.press(screen.getByText('Supprimer mon compte'));
      expect(await screen.findByText('Supprimer ton compte ?')).toBeTruthy();
    }

    it('demande confirmation, supprime puis revient à l’accueil déconnecté', async () => {
      await surConfirmation();
      expect(api.comptesSupprimes).toBe(0);
      await confirmer('Supprimer');
      expect(await screen.findByText('Continuer avec un e-mail')).toBeTruthy();
      expect(screen).toHavePathname('/bienvenue');
      expect(api.comptesSupprimes).toBe(1);
      expect(api.appels()).not.toContain('/auth/deconnexion');
      expect(await SecureStore.getItemAsync(CLE)).toBeNull();
    });

    it('annule sans rien envoyer', async () => {
      await surConfirmation();
      await fireEvent.press(screen.getByText('Annuler'));
      expect(screen.queryByText('Supprimer ton compte ?')).toBeNull();
      expect(screen.getByText('Supprimer mon compte')).toBeTruthy();
      expect(api.comptesSupprimes).toBe(0);
    });

    it('affiche l’erreur et garde la session si la suppression échoue', async () => {
      api.suppressionEnPanne = true;
      await surConfirmation();
      await confirmer('Supprimer');
      expect(await screen.findByText('Une erreur est survenue.')).toBeTruthy();
      expect(screen.getByText('Supprimer ton compte ?')).toBeTruthy();
      expect(await SecureStore.getItemAsync(CLE)).not.toBeNull();
    });
  });

  describe('voyages et pays visités (T01.5, T01.4)', () => {
    const profilAvec = (voyages: number, paysVisites: number) => ({
      pseudo: 'lea',
      prenom: 'Léa',
      bio: null,
      centresInteret: [],
      voyages,
      paysVisites,
    });

    it('affiche le nombre de voyages et de pays visités rendus par l’API', async () => {
      api.profil = profilAvec(5, 3);
      await seConnecter();
      await fireEvent.press(screen.getByRole('button', { name: 'Mon profil' }));
      expect(await screen.findByText('voyages')).toBeTruthy();
      expect(screen.getByText('5')).toBeTruthy();
      expect(screen.getByText('pays visités')).toBeTruthy();
      expect(screen.getByText('3')).toBeTruthy();
    });

    it('accorde au singulier pour un seul voyage et un seul pays', async () => {
      api.profil = profilAvec(1, 1);
      await seConnecter();
      await fireEvent.press(screen.getByRole('button', { name: 'Mon profil' }));
      expect(await screen.findByText('voyage')).toBeTruthy();
      expect(screen.getByText('pays visité')).toBeTruthy();
      expect(screen.getAllByText('1')).toHaveLength(2);
    });

    it('affiche zéro sans voyage terminé', async () => {
      api.profil = profilAvec(0, 0);
      await seConnecter();
      await fireEvent.press(screen.getByRole('button', { name: 'Mon profil' }));
      expect(await screen.findByText('voyage')).toBeTruthy();
      expect(screen.getByText('pays visité')).toBeTruthy();
      expect(screen.getAllByText('0')).toHaveLength(2);
    });
  });

  describe('modification du profil', () => {
    async function surEdition() {
      api.profil = {
        pseudo: 'lea',
        prenom: 'Léa',
        bio: 'En route !',
        centresInteret: [],
        paysVisites: 0,
        voyages: 0,
      };
      await seConnecter();
      await fireEvent.press(screen.getByRole('button', { name: 'Mon profil' }));
      expect(await screen.findByText('En route !')).toBeTruthy();
      await fireEvent.press(screen.getByText('Modifier mon profil'));
      expect(await screen.findByLabelText('Pseudo')).toBeTruthy();
    }

    it('préremplit le formulaire, enregistre et affiche le nouveau profil', async () => {
      await surEdition();
      expect(screen.getByLabelText('Pseudo').props.value).toBe('lea');
      expect(screen.getByLabelText('Prénom (facultatif)').props.value).toBe('Léa');
      await fireEvent.changeText(screen.getByLabelText('Pseudo'), ' Zoé-Martin ');
      await fireEvent.changeText(screen.getByLabelText('Prénom (facultatif)'), '');
      await fireEvent.changeText(screen.getByLabelText('Bio (facultatif)'), 'Toujours partante.');
      await fireEvent.press(screen.getByText('Enregistrer'));

      expect(await screen.findByRole('header', { name: 'Zoé-Martin' })).toBeTruthy();
      expect(screen.getByText('Toujours partante.')).toBeTruthy();
      expect(screen.queryByText('Léa')).toBeNull();
      expect(screen.queryByLabelText('Pseudo')).toBeNull();
      expect(api.profil).toEqual({
        pseudo: 'Zoé-Martin',
        prenom: null,
        bio: 'Toujours partante.',
        centresInteret: [],
        paysVisites: 0,
        voyages: 0,
      });
    });

    it('valide les champs avec les règles de la création, sans appeler l’API', async () => {
      await surEdition();
      const appelsAvant = api.appels().length;
      await fireEvent.changeText(screen.getByLabelText('Pseudo'), 'zo');
      await fireEvent.press(screen.getByText('Enregistrer'));
      expect(await screen.findByText('Au moins 3 caractères')).toBeTruthy();
      await fireEvent.changeText(screen.getByLabelText('Pseudo'), 'zoé martin');
      await fireEvent.press(screen.getByText('Enregistrer'));
      expect(await screen.findByText('Lettres, chiffres, « - » et « _ » seulement')).toBeTruthy();
      expect(api.appels().length).toBe(appelsAvant);
    });

    it('affiche un message clair si le pseudo est déjà pris, et reste en édition', async () => {
      api.pseudosPris.add('zoe');
      await surEdition();
      await fireEvent.changeText(screen.getByLabelText('Pseudo'), 'Zoe');
      await fireEvent.press(screen.getByText('Enregistrer'));
      expect(await screen.findByText('Ce pseudo est déjà pris, choisis-en un autre.')).toBeTruthy();
      expect(screen.getByLabelText('Pseudo')).toBeTruthy();
      expect(api.profil?.pseudo).toBe('lea');
    });

    it('annule sans rien envoyer', async () => {
      await surEdition();
      const appelsAvant = api.appels().length;
      await fireEvent.changeText(screen.getByLabelText('Pseudo'), 'autre');
      await fireEvent.press(screen.getByRole('button', { name: 'Annuler' }));
      expect(await screen.findByText('@lea')).toBeTruthy();
      expect(screen.queryByLabelText('Pseudo')).toBeNull();
      expect(api.appels().length).toBe(appelsAvant);
    });
  });

  describe('centres d’intérêts', () => {
    async function surProfil() {
      api.profil = {
        pseudo: 'lea',
        prenom: 'Léa',
        bio: null,
        centresInteret: ['nature'],
        paysVisites: 0,
        voyages: 0,
      };
      await seConnecter();
      await fireEvent.press(screen.getByRole('button', { name: 'Mon profil' }));
      expect(await screen.findByText('Nature')).toBeTruthy();
    }

    it('affiche mes centres, puis enregistre une nouvelle sélection', async () => {
      await surProfil();
      expect(screen.queryByText('Culture')).toBeNull();
      await fireEvent.press(screen.getByText('Modifier mon profil'));
      const nature = screen.getByRole('checkbox', { name: 'Nature' });
      expect(nature.props.accessibilityState).toEqual({ checked: true });
      await fireEvent.press(screen.getByRole('checkbox', { name: 'Culture' }));
      await fireEvent.press(screen.getByRole('checkbox', { name: 'Sport' }));
      await fireEvent.press(nature);
      await fireEvent.press(screen.getByText('Enregistrer'));

      expect(await screen.findByText('Modifier mon profil')).toBeTruthy();
      expect(api.profil?.centresInteret).toEqual(['culture', 'sport']);
      expect(await screen.findByText('Culture')).toBeTruthy();
      expect(screen.getByText('Sport')).toBeTruthy();
      expect(screen.queryByText('Nature')).toBeNull();
      expect(screen.queryByRole('checkbox')).toBeNull();
    });

    it('propose de choisir quand aucun centre n’est choisi', async () => {
      api.profil = {
        pseudo: 'lea',
        prenom: 'Léa',
        bio: null,
        centresInteret: [],
        paysVisites: 0,
        voyages: 0,
      };
      await seConnecter();
      await fireEvent.press(screen.getByRole('button', { name: 'Mon profil' }));
      expect(await screen.findByText('Aucun centre d’intérêt choisi.')).toBeTruthy();
      await fireEvent.press(screen.getByText('Modifier mon profil'));
      expect(screen.getAllByRole('checkbox')).toHaveLength(CENTRES_INTERET.length);
    });

    it('annule sans rien envoyer', async () => {
      await surProfil();
      const appelsAvant = api.appels().length;
      await fireEvent.press(screen.getByText('Modifier mon profil'));
      await fireEvent.press(screen.getByRole('checkbox', { name: 'Plage' }));
      await fireEvent.press(screen.getByRole('button', { name: 'Annuler' }));
      expect(screen.queryByText('Plage')).toBeNull();
      expect(api.appels().length).toBe(appelsAvant);
    });

    it('affiche l’erreur et garde la sélection si l’enregistrement échoue', async () => {
      api.centresEnPanne = true;
      await surProfil();
      await fireEvent.press(screen.getByText('Modifier mon profil'));
      await fireEvent.press(screen.getByRole('checkbox', { name: 'Plage' }));
      await fireEvent.press(screen.getByText('Enregistrer'));
      expect(await screen.findByText('Une erreur est survenue.')).toBeTruthy();
      expect(screen.getByRole('checkbox', { name: 'Plage' }).props.accessibilityState).toEqual({
        checked: true,
      });
      expect(api.profil?.centresInteret).toEqual(['nature']);
    });
  });

  describe('création d’un groupe', () => {
    async function surNouveauGroupe() {
      await seConnecter();
      await fireEvent.press(await screen.findByText('Créer un groupe'));
      expect(await screen.findByText('Nouveau groupe')).toBeTruthy();
      expect(screen).toHavePathname('/nouveau-groupe');
    }

    async function choisirPays(recherche: string, nom: string) {
      await fireEvent.changeText(screen.getByLabelText('Pays'), recherche);
      await fireEvent.press(await screen.findByText(nom));
    }

    it('crée le groupe puis l’ouvre', async () => {
      await surNouveauGroupe();
      await fireEvent.changeText(screen.getByLabelText('Nom du groupe'), ' Tokyo entre amis ');
      await choisirPays('jap', 'Japon');
      await fireEvent.changeText(screen.getByLabelText('Ville (facultatif)'), 'Tokyo');
      await fireEvent.changeText(screen.getByLabelText('Date de début'), '1/4/2027');
      await fireEvent.changeText(screen.getByLabelText('Date de fin'), '10/04/2027');
      await fireEvent.press(screen.getByText('Créer le groupe'));

      expect(await screen.findByText('Prochaine activité')).toBeTruthy();
      expect(screen).toHavePathname('/groupes/groupe-1');
      expect(api.groupes).toEqual([
        {
          id: 'groupe-1',
          nom: 'Tokyo entre amis',
          paysCode: 'JP',
          ville: 'Tokyo',
          dateDebut: '2027-04-01',
          dateFin: '2027-04-10',
          devise: 'EUR',
        },
      ]);
    });

    it('cherche le pays sans accents et permet de changer de devise', async () => {
      await surNouveauGroupe();
      await fireEvent.changeText(screen.getByLabelText('Nom du groupe'), 'Galápagos');
      await choisirPays('equat', 'Équateur');
      await fireEvent.changeText(screen.getByLabelText('Date de début'), '02/01/2028');
      await fireEvent.changeText(screen.getByLabelText('Date de fin'), '02/01/2028');
      expect(screen.getByRole('radio', { name: 'EUR', checked: true })).toBeTruthy();
      await fireEvent.press(screen.getByRole('radio', { name: 'USD' }));
      expect(screen.getByRole('radio', { name: 'USD', checked: true })).toBeTruthy();
      await fireEvent.press(screen.getByText('Créer le groupe'));

      expect(await screen.findByText('Prochaine activité')).toBeTruthy();
      expect(api.groupes[0]).toMatchObject({ paysCode: 'EC', ville: null, devise: 'USD' });
    });

    it('valide les champs avant l’envoi', async () => {
      await surNouveauGroupe();
      const appelsAvant = api.appels().length;
      await fireEvent.changeText(screen.getByLabelText('Nom du groupe'), 'ab');
      // Pays tapé mais pas choisi dans la liste.
      await fireEvent.changeText(screen.getByLabelText('Pays'), 'Japon');
      await fireEvent.changeText(screen.getByLabelText('Date de début'), '2027-04-01');
      await fireEvent.changeText(screen.getByLabelText('Date de fin'), '31/02/2027');
      await fireEvent.press(screen.getByText('Créer le groupe'));
      expect(await screen.findByText('Au moins 3 caractères')).toBeTruthy();
      expect(screen.getByText('Choisis un pays dans la liste')).toBeTruthy();
      expect(screen.getAllByText('Date au format JJ/MM/AAAA')).toHaveLength(2);

      await fireEvent.changeText(screen.getByLabelText('Date de début'), '10/04/2027');
      await fireEvent.changeText(screen.getByLabelText('Date de fin'), '09/04/2027');
      await fireEvent.press(screen.getByText('Créer le groupe'));
      expect(
        await screen.findByText('La fin doit être le même jour que le début ou après'),
      ).toBeTruthy();
      expect(api.appels().length).toBe(appelsAvant);
      expect(screen).toHavePathname('/nouveau-groupe');
    });
  });
});
