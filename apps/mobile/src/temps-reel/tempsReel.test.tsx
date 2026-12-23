import { CHEMIN_TEMPS_REEL, type Message } from '@allonzy/shared';
import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import { useQuery } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { AppState, type AppStateStatus, Text } from 'react-native';

import { ClientApi } from '../api';
import { cles } from '../donnees/cles';
import { FournisseurDonnees } from '../donnees/FournisseurDonnees';
import { FournisseurSession, useSession } from '../session/session';
import { type ApiSimulee, simulerApi, stockageMemoire } from '../test/apiSimulee';
import { ServeurTempsReelSimule } from '../test/serveurTempsReelSimule';
import {
  ATTENTE_APRES_REFUS_MS,
  ATTENTE_COUPURE_MS,
  ConnexionTempsReel,
  DUREE_CONNEXION_STABLE_MS,
  origineApi,
} from './connexion';
import { FournisseurTempsReel, useSalonGroupe } from './FournisseurTempsReel';

const URL = 'https://api.test:8445/api/v1';
const G1 = '00000000-0000-4000-8000-000000000001';
const G2 = '00000000-0000-4000-8000-000000000002';

/** Fait comme si la connexion était ouverte depuis longtemps (coupure à l'expiration du jeton). */
function plusTard() {
  const maintenant = Date.now() + DUREE_CONNEXION_STABLE_MS;
  jest.spyOn(Date, 'now').mockReturnValue(maintenant);
}

/** Laisse passer les promesses en attente (jeton demandé de façon asynchrone). */
const attendre = () => act(() => new Promise<void>((resoudre) => setTimeout(resoudre, 0)));

describe('origineApi', () => {
  it("garde le schéma, l'hôte et le port", () => {
    expect(origineApi(URL)).toBe('https://api.test:8445');
    expect(origineApi('http://127.0.0.1:3000/api/v1')).toBe('http://127.0.0.1:3000');
    expect(() => origineApi('api.test/api/v1')).toThrow();
  });
});

describe('ConnexionTempsReel', () => {
  let serveur: ServeurTempsReelSimule;
  let jetons: string[];
  let renouvellements: boolean[];
  let rappels: {
    resynchroniser: jest.Mock<() => void>;
    groupeRetire: jest.Mock<(id: string) => void>;
    groupeAjoute: jest.Mock<(id: string) => void>;
    messageRecu: jest.Mock<(message: Message) => void>;
    messageModifie: jest.Mock<(message: Message) => void>;
    messageSupprime: jest.Mock<(groupeId: string, messageId: string) => void>;
    listeModifiee: jest.Mock<(id: string) => void>;
    galerieModifiee: jest.Mock<(id: string) => void>;
    accueilModifie: jest.Mock<(id: string) => void>;
  };

  beforeEach(() => {
    serveur = new ServeurTempsReelSimule();
    serveur.groupesAutorises.add(G1).add(G2);
    // Le jeton courant, puis un nouveau à chaque renouvellement.
    jetons = ['acces-1'];
    renouvellements = [];
    rappels = {
      resynchroniser: jest.fn(),
      groupeRetire: jest.fn(),
      groupeAjoute: jest.fn(),
      messageRecu: jest.fn(),
      messageModifie: jest.fn(),
      messageSupprime: jest.fn(),
      listeModifiee: jest.fn(),
      galerieModifiee: jest.fn(),
      accueilModifie: jest.fn(),
    };
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  function connecter() {
    const connexion = new ConnexionTempsReel(
      URL,
      (renouveler) => {
        renouvellements.push(renouveler);
        if (renouveler) jetons.push(`acces-${String(jetons.length + 1)}`);
        return Promise.resolve(jetons.at(-1) ?? null);
      },
      rappels,
      serveur.fabrique,
    );
    connexion.demarrer();
    return connexion;
  }

  it("s'authentifie par le jeton d'accès, sur le chemin de l'API", async () => {
    serveur.jetonsValides.add('acces-1');
    connecter();
    await attendre();

    expect(serveur.socket.url).toBe('https://api.test:8445');
    expect(serveur.socket.options).toMatchObject({
      path: CHEMIN_TEMPS_REEL,
      transports: ['websocket'],
      autoConnect: false,
    });
    expect(serveur.jetonsRecus).toEqual(['acces-1']);
    expect(serveur.socket.connected).toBe(true);
    expect(rappels.resynchroniser).not.toHaveBeenCalled();
  });

  it('refusée sans jeton valide : réessaie avec un jeton renouvelé', async () => {
    serveur.jetonsValides.add('acces-2');
    connecter();
    await attendre();
    await attendre();

    expect(serveur.jetonsRecus).toEqual(['acces-1', 'acces-2']);
    expect(renouvellements).toEqual([false, true]);
    expect(serveur.socket.connected).toBe(true);
  });

  it('refusée même après renouvellement : patiente avant le nouvel essai', async () => {
    jest.useFakeTimers();
    try {
      connecter();
      await act(() => jest.advanceTimersByTimeAsync(0));
      await act(() => jest.advanceTimersByTimeAsync(0));
      expect(serveur.jetonsRecus).toEqual(['acces-1', 'acces-2']);

      await act(() => jest.advanceTimersByTimeAsync(ATTENTE_APRES_REFUS_MS - 1));
      expect(serveur.jetonsRecus).toHaveLength(2);
      serveur.jetonsValides.add('acces-3');
      await act(() => jest.advanceTimersByTimeAsync(1));
      expect(serveur.jetonsRecus).toEqual(['acces-1', 'acces-2', 'acces-3']);
      expect(serveur.socket.connected).toBe(true);
    } finally {
      jest.useRealTimers();
    }
  });

  it('coupée par le serveur (jeton expiré) : se reconnecte, rejoint ses salons et resynchronise', async () => {
    serveur.jetonsValides.add('acces-1').add('acces-2');
    const connexion = connecter();
    await attendre();
    connexion.rejoindreGroupe(G1);
    expect(serveur.socket.salons()).toEqual([G1]);

    plusTard();
    serveur.socket.couperParServeur();
    await attendre();
    await attendre();

    expect(serveur.jetonsRecus).toEqual(['acces-1', 'acces-2']);
    expect(serveur.socket.connected).toBe(true);
    expect(serveur.socket.salons()).toEqual([G1]);
    expect(rappels.resynchroniser).toHaveBeenCalledTimes(1);
  });

  it('resynchronise une fois les salons rejoints, pas avant', async () => {
    serveur.jetonsValides.add('acces-1');
    const connexion = connecter();
    await attendre();
    connexion.rejoindreGroupe(G1);
    serveur.accusesDifferes = true;

    serveur.socket.perdreReseau();
    serveur.socket.retablirReseau();
    await attendre();
    expect(rappels.resynchroniser).not.toHaveBeenCalled();
    serveur.libererAccuses();
    await attendre();
    expect(rappels.resynchroniser).toHaveBeenCalledTimes(1);
  });

  it('coupures serveur rapides et répétées : attente croissante, sans boucle', async () => {
    jest.useFakeTimers();
    try {
      for (let i = 1; i <= 5; i += 1) serveur.jetonsValides.add(`acces-${String(i)}`);
      connecter();
      await act(() => jest.advanceTimersByTimeAsync(0));
      const essais = () => serveur.jetonsRecus.length;

      // Première coupure rapide : 1 s d'attente, puis 2 s à la suivante.
      serveur.socket.couperParServeur();
      await act(() => jest.advanceTimersByTimeAsync(ATTENTE_COUPURE_MS - 1));
      expect(essais()).toBe(1);
      await act(() => jest.advanceTimersByTimeAsync(1));
      expect(essais()).toBe(2);

      serveur.socket.couperParServeur();
      await act(() => jest.advanceTimersByTimeAsync(2 * ATTENTE_COUPURE_MS - 1));
      expect(essais()).toBe(2);
      await act(() => jest.advanceTimersByTimeAsync(1));
      expect(essais()).toBe(3);
      expect(serveur.socket.connected).toBe(true);
    } finally {
      jest.useRealTimers();
    }
  });

  it('perte de réseau : la reconnexion de Socket.IO rejoint les salons et resynchronise', async () => {
    serveur.jetonsValides.add('acces-1');
    const connexion = connecter();
    await attendre();
    connexion.rejoindreGroupe(G1);

    serveur.socket.perdreReseau();
    expect(rappels.resynchroniser).not.toHaveBeenCalled();
    serveur.socket.retablirReseau();
    await attendre();

    expect(serveur.socket.connected).toBe(true);
    expect(serveur.socket.salons()).toEqual([G1]);
    expect(rappels.resynchroniser).toHaveBeenCalledTimes(1);
  });

  it('retour au premier plan : resynchronise si connectée, sinon se reconnecte', async () => {
    serveur.jetonsValides.add('acces-1');
    const connexion = connecter();
    await attendre();
    connexion.premierPlan();
    expect(rappels.resynchroniser).toHaveBeenCalledTimes(1);

    serveur.socket.perdreReseau();
    serveur.reseauCoupe = false; // réseau revenu, mais Socket.IO attend encore avant de réessayer
    connexion.premierPlan();
    await attendre();
    expect(serveur.socket.connected).toBe(true);
    expect(rappels.resynchroniser).toHaveBeenCalledTimes(2);
  });

  it('groupe retiré par le serveur : prévient le cache et ne rejoint plus le salon', async () => {
    serveur.jetonsValides.add('acces-1');
    const connexion = connecter();
    await attendre();
    connexion.rejoindreGroupe(G1);
    connexion.rejoindreGroupe(G2);

    serveur.socket.recevoir('groupe:retire', { groupeId: 'pas-un-uuid' });
    expect(rappels.groupeRetire).not.toHaveBeenCalled();
    serveur.socket.recevoir('groupe:retire', { groupeId: G1 });
    expect(rappels.groupeRetire).toHaveBeenCalledWith(G1);

    serveur.socket.perdreReseau();
    serveur.socket.retablirReseau();
    await attendre();
    expect(serveur.socket.salons()).toEqual([G2]);
  });

  it('ajouté à un groupe par un administrateur : prévient le cache', async () => {
    serveur.jetonsValides.add('acces-1');
    connecter();
    await attendre();

    serveur.socket.recevoir('groupe:ajoute', { groupeId: 'pas-un-uuid' });
    expect(rappels.groupeAjoute).not.toHaveBeenCalled();
    serveur.socket.recevoir('groupe:ajoute', { groupeId: G1 });
    expect(rappels.groupeAjoute).toHaveBeenCalledWith(G1);
  });

  it('nouveau message : transmis au cache seulement s’il est valide et d’un salon rejoint', async () => {
    serveur.jetonsValides.add('acces-1');
    const connexion = connecter();
    await attendre();
    const quitter = connexion.rejoindreGroupe(G1);
    const message: Message = {
      id: G2,
      groupeId: G1,
      contenu: 'On réserve le tram 28 ?',
      creeLe: '2027-04-13T09:41:00.000Z',
      auteur: { utilisateurId: G2, pseudo: 'hugo' },
    };

    serveur.socket.recevoir('message:nouveau', { ...message, contenu: 'a'.repeat(2001) });
    serveur.socket.recevoir('message:nouveau', { ...message, groupeId: G2 });
    expect(rappels.messageRecu).not.toHaveBeenCalled();
    serveur.socket.recevoir('message:nouveau', message);
    expect(rappels.messageRecu).toHaveBeenCalledWith(message);

    // Sondage voté (T03.4) : même contrôle du salon et du format.
    serveur.socket.recevoir('message:modifie', { ...message, groupeId: G2 });
    expect(rappels.messageModifie).not.toHaveBeenCalled();
    serveur.socket.recevoir('message:modifie', message);
    expect(rappels.messageModifie).toHaveBeenCalledWith(message);

    // Message retiré par son auteur (T03.3) : même contrôle du salon et du format.
    serveur.socket.recevoir('message:supprime', { groupeId: G1, messageId: 'x' });
    serveur.socket.recevoir('message:supprime', { groupeId: G2, messageId: G2 });
    expect(rappels.messageSupprime).not.toHaveBeenCalled();
    serveur.socket.recevoir('message:supprime', { groupeId: G1, messageId: G2 });
    expect(rappels.messageSupprime).toHaveBeenCalledWith(G1, G2);

    quitter();
    serveur.socket.recevoir('message:nouveau', message);
    serveur.socket.recevoir('message:modifie', message);
    serveur.socket.recevoir('message:supprime', { groupeId: G1, messageId: G2 });
    expect(rappels.messageRecu).toHaveBeenCalledTimes(1);
    expect(rappels.messageModifie).toHaveBeenCalledTimes(1);
    expect(rappels.messageSupprime).toHaveBeenCalledTimes(1);
  });

  it('liste commune modifiée : transmise seulement pour un salon rejoint', async () => {
    serveur.jetonsValides.add('acces-1');
    const connexion = connecter();
    await attendre();
    const quitter = connexion.rejoindreGroupe(G1);

    serveur.socket.recevoir('liste:modifiee', { groupeId: 'pas-un-uuid' });
    serveur.socket.recevoir('liste:modifiee', { groupeId: G2 });
    expect(rappels.listeModifiee).not.toHaveBeenCalled();
    serveur.socket.recevoir('liste:modifiee', { groupeId: G1 });
    expect(rappels.listeModifiee).toHaveBeenCalledWith(G1);

    quitter();
    serveur.socket.recevoir('liste:modifiee', { groupeId: G1 });
    expect(rappels.listeModifiee).toHaveBeenCalledTimes(1);
  });

  it('galerie modifiée : transmise seulement pour un salon rejoint (T07.1)', async () => {
    serveur.jetonsValides.add('acces-1');
    const connexion = connecter();
    await attendre();
    const quitter = connexion.rejoindreGroupe(G1);

    serveur.socket.recevoir('galerie:modifiee', { groupeId: G2 });
    expect(rappels.galerieModifiee).not.toHaveBeenCalled();
    serveur.socket.recevoir('galerie:modifiee', { groupeId: G1 });
    expect(rappels.galerieModifiee).toHaveBeenCalledWith(G1);

    quitter();
    serveur.socket.recevoir('galerie:modifiee', { groupeId: G1 });
    expect(rappels.galerieModifiee).toHaveBeenCalledTimes(1);
  });

  it('accueil modifié : transmis seulement pour un salon rejoint', async () => {
    serveur.jetonsValides.add('acces-1');
    const connexion = connecter();
    await attendre();
    connexion.rejoindreGroupe(G1);

    serveur.socket.recevoir('accueil:modifie', { groupeId: G2 });
    serveur.socket.recevoir('accueil:modifie', { groupeId: 'pas-un-uuid' });
    expect(rappels.accueilModifie).not.toHaveBeenCalled();
    serveur.socket.recevoir('accueil:modifie', { groupeId: G1 });
    expect(rappels.accueilModifie).toHaveBeenCalledWith(G1);
  });

  it('salon refusé (plus membre) : traité comme un retrait', async () => {
    serveur.jetonsValides.add('acces-1');
    serveur.groupesAutorises.delete(G2);
    const connexion = connecter();
    await attendre();
    connexion.rejoindreGroupe(G2);

    expect(rappels.groupeRetire).toHaveBeenCalledWith(G2);
    expect(serveur.socket.salons()).toEqual([]);
  });

  it('quitte un salon quand plus aucun écran ne le demande', async () => {
    serveur.jetonsValides.add('acces-1');
    const connexion = connecter();
    await attendre();
    const liberer1 = connexion.rejoindreGroupe(G1);
    const liberer2 = connexion.rejoindreGroupe(G1);
    liberer1();
    liberer1();
    expect(serveur.socket.salons()).toEqual([G1]);
    liberer2();
    expect(serveur.socket.salons()).toEqual([]);
    expect(serveur.emissions.map((e) => e.evenement)).toEqual([
      'groupe:rejoindre',
      'groupe:quitter',
    ]);
  });

  it('fermée : se déconnecte et ne réessaie plus', async () => {
    serveur.jetonsValides.add('acces-1');
    const connexion = connecter();
    await attendre();
    connexion.fermer();

    expect(serveur.socket.connected).toBe(false);
    serveur.socket.couperParServeur();
    connexion.premierPlan();
    await attendre();
    expect(serveur.jetonsRecus).toEqual(['acces-1']);
  });
});

describe('FournisseurTempsReel', () => {
  let api: ApiSimulee;
  let client: ClientApi;
  let serveur: ServeurTempsReelSimule;
  let lectures: number;
  let changerEtat: ((etat: AppStateStatus) => void) | undefined;

  beforeEach(() => {
    api = simulerApi();
    api.jetonsValides.add('rafraichissement-0');
    client = new ClientApi(URL, stockageMemoire('rafraichissement-0'), api.fetch);
    serveur = new ServeurTempsReelSimule();
    serveur.accepter = (jeton) => api.accesValides.has(jeton);
    serveur.groupesAutorises.add(G1);
    lectures = 0;
    jest.spyOn(AppState, 'addEventListener').mockImplementation((type, ecouteur) => {
      if (type === 'change') changerEtat = ecouteur;
      return { remove: () => undefined };
    });
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  /** Écran d'un groupe : lit le groupe par la couche de données et rejoint son salon. */
  function EcranGroupe() {
    const { deconnecter } = useSession();
    useSalonGroupe(G1);
    const { data } = useQuery({
      queryKey: cles.groupes.detail(G1),
      queryFn: () => {
        lectures += 1;
        return Promise.resolve(`lecture ${String(lectures)}`);
      },
    });
    return (
      <Text testID="groupe" onPress={() => void deconnecter()}>
        {data ?? '…'}
      </Text>
    );
  }

  async function monter() {
    await render(
      <FournisseurSession client={client}>
        <FournisseurDonnees>
          <FournisseurTempsReel urlApi={URL} fabrique={serveur.fabrique}>
            <EcranGroupe />
          </FournisseurTempsReel>
        </FournisseurDonnees>
      </FournisseurSession>,
    );
    await screen.findByText('lecture 1');
    await waitFor(() => {
      expect(serveur.socket.salons()).toEqual([G1]);
    });
  }

  it('se connecte avec le jeton de la session et rejoint le salon du groupe affiché', async () => {
    await monter();
    expect(serveur.jetonsRecus).toHaveLength(1);
    expect(api.accesValides.has(serveur.jetonsRecus[0] ?? '')).toBe(true);
  });

  it('session refusée : pas de connexion et session perdue', async () => {
    await monter();
    // Jeton d'accès révoqué et session close côté serveur.
    api.accesValides.clear();
    api.jetonsValides.clear();
    plusTard();
    await act(() => {
      serveur.socket.couperParServeur();
    });
    await waitFor(() => {
      expect(serveur.socket.connected).toBe(false);
      expect(serveur.socket.active).toBe(false);
    });
    await waitFor(() => {
      expect(screen.queryByText('lecture 1')).toBeNull();
    });
  });

  it("met à jour le cache : resynchronisation à la reconnexion et retrait d'un groupe", async () => {
    await monter();

    await act(() => {
      serveur.socket.perdreReseau();
      serveur.socket.retablirReseau();
    });
    expect(await screen.findByText('lecture 2')).toBeTruthy();

    await act(() => {
      serveur.socket.recevoir('groupe:retire', { groupeId: G1 });
    });
    expect(await screen.findByText('lecture 3')).toBeTruthy();
  });

  it('resynchronise au retour au premier plan', async () => {
    await monter();
    await act(() => {
      changerEtat?.('active');
    });
    expect(await screen.findByText('lecture 2')).toBeTruthy();
  });

  it("se déconnecte proprement à la déconnexion de l'utilisateur", async () => {
    await monter();
    const socket = serveur.socket;
    await fireEvent.press(screen.getByTestId('groupe'));

    await waitFor(() => {
      expect(socket.connected).toBe(false);
    });
    expect(socket.salons()).toEqual([]);
    // Plus aucun essai après la déconnexion, même si le serveur coupait encore.
    socket.couperParServeur();
    await attendre();
    expect(serveur.sockets).toHaveLength(1);
    expect(serveur.jetonsRecus).toHaveLength(1);
  });
});
