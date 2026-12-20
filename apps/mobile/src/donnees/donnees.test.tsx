import type { UtilisateurConnecte } from '@allonzy/shared';
import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import { type QueryClient, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { AppState, type AppStateStatus } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { ClientApi, ErreurClientApi } from '../api';
import { Ecran, Texte } from '../composants';
import { FournisseurSession, useSession } from '../session/session';
import { type ApiSimulee, simulerApi, stockageMemoire } from '../test/apiSimulee';
import {
  cles,
  doitReessayer,
  EtatRequete,
  FournisseurDonnees,
  messageErreur,
  useCreerGroupe,
  useCreerProfil,
  useMoi,
  useTirerPourRafraichir,
} from '.';

const URL = 'http://api.test/api/v1';

let api: ApiSimulee;
let client: ClientApi;

afterEach(() => {
  jest.restoreAllMocks();
});

beforeEach(() => {
  // Session déjà ouverte : un jeton de rafraîchissement valide est stocké.
  api = simulerApi();
  api.jetonsValides.add('rafraichissement-0');
  client = new ClientApi(URL, stockageMemoire('rafraichissement-0'), api.fetch);
});

/** Monte un écran sous la session et la couche de données, une fois la session restaurée. */
async function monter(ecran: React.ReactElement) {
  function AttendreSession() {
    const { chargement } = useSession();
    return chargement ? <Texte>session…</Texte> : ecran;
  }
  const zones = { top: 0, left: 0, right: 0, bottom: 0 };
  await render(
    <SafeAreaProvider
      initialMetrics={{ insets: zones, frame: { x: 0, y: 0, width: 390, height: 844 } }}
    >
      <FournisseurSession client={client}>
        <FournisseurDonnees>
          <AttendreSession />
        </FournisseurDonnees>
      </FournisseurSession>
    </SafeAreaProvider>,
  );
  await screen.findByTestId('ecran');
}

/** Geste de tirer-pour-rafraîchir : le simulacre de RefreshControl ne garde pas ses props. */
function tirerPourRafraichir() {
  let noeud = screen.getByTestId('ecran').parent;
  while (noeud && !noeud.props.refreshControl) noeud = noeud.parent;
  const controle = noeud?.props.refreshControl as { props: { onRefresh: () => void } } | undefined;
  if (!controle) throw new Error('Pas de tirer-pour-rafraîchir sur cet écran.');
  controle.props.onRefresh();
}

const appelsMoi = () => api.appels().filter((c) => c === '/auth/moi').length;

function EcranMoi() {
  const moi = useMoi();
  const rafraichir = useTirerPourRafraichir(moi.refetch);
  return (
    <Ecran rafraichir={rafraichir}>
      <Texte testID="ecran">Profil</Texte>
      <EtatRequete requete={moi}>
        {(u: UtilisateurConnecte) => <Texte>{u.pseudo}</Texte>}
      </EtatRequete>
    </Ecran>
  );
}

describe('messages et nouveaux essais', () => {
  it('affiche le message français de l’API, ou un message générique', () => {
    expect(messageErreur(new ErreurClientApi(409, 'PSEUDO_PRIS', 'Ce pseudo est déjà pris.'))).toBe(
      'Ce pseudo est déjà pris.',
    );
    expect(messageErreur(new TypeError('x is undefined'))).toBe(
      'Une erreur est survenue. Réessaie.',
    );
  });

  it('ne réessaie que les erreurs réseau et serveur, deux fois au plus', () => {
    expect(doitReessayer(0, new ErreurClientApi(0, 'RESEAU', ''))).toBe(true);
    expect(doitReessayer(1, new ErreurClientApi(503, 'INDISPONIBLE', ''))).toBe(true);
    expect(doitReessayer(2, new ErreurClientApi(503, 'INDISPONIBLE', ''))).toBe(false);
    expect(doitReessayer(0, new ErreurClientApi(404, 'NON_TROUVE', ''))).toBe(false);
  });
});

describe('EtatRequete', () => {
  it('montre le chargement, puis l’erreur en français avec « Réessayer », puis les données', async () => {
    let echouer = true;
    let terminer: () => void = () => undefined;
    function Ecran2() {
      const requete = useQuery({
        queryKey: ['essai'],
        queryFn: () =>
          new Promise<string>((ok, ko) => {
            terminer = () => {
              if (echouer)
                ko(new ErreurClientApi(403, 'INTERDIT', 'Tu n’es pas membre de ce groupe.'));
              else ok('Voyage à Lisbonne');
            };
          }),
      });
      return (
        <>
          <Texte testID="ecran">-</Texte>
          <EtatRequete requete={requete}>{(titre) => <Texte>{titre}</Texte>}</EtatRequete>
        </>
      );
    }
    await monter(<Ecran2 />);
    expect(screen.getByText('Chargement…')).toBeTruthy();

    await act(() => {
      terminer();
    });
    expect(await screen.findByText('Tu n’es pas membre de ce groupe.')).toBeTruthy();

    echouer = false;
    await fireEvent.press(screen.getByText('Réessayer'));
    await act(() => {
      terminer();
    });
    expect(await screen.findByText('Voyage à Lisbonne')).toBeTruthy();
  });

  it('montre l’état vide commun quand la liste est vide', async () => {
    function Liste() {
      const requete = useQuery({ queryKey: cles.groupes.liste(), queryFn: () => [] as string[] });
      return (
        <>
          <Texte testID="ecran">-</Texte>
          <EtatRequete
            requete={requete}
            vide={{ titre: 'Aucun groupe', estVide: (groupes) => groupes.length === 0 }}
          >
            {(groupes) => <Texte>{groupes.join(', ')}</Texte>}
          </EtatRequete>
        </>
      );
    }
    await monter(<Liste />);
    expect(await screen.findByText('Aucun groupe')).toBeTruthy();
  });
});

describe('invalidation après une modification', () => {
  it('créer un groupe rafraîchit « mes groupes », pas le reste', async () => {
    api.groupes.push({ id: 'g-lisbonne', nom: 'Lisbonne' });
    const lectures = { groupes: 0, detail: 0 };
    function MesGroupes() {
      const liste = useQuery({
        queryKey: cles.groupes.liste(),
        queryFn: () => {
          lectures.groupes += 1;
          return api.groupes.map((g) => g.nom as string);
        },
      });
      useQuery({
        queryKey: cles.moi,
        queryFn: () => {
          lectures.detail += 1;
          return null;
        },
      });
      const creer = useCreerGroupe();
      return (
        <>
          <Texte testID="ecran">-</Texte>
          <Texte
            onPress={() => {
              creer.mutate({
                nom: 'Porto',
                paysCode: 'PT',
                dateDebut: '2027-05-01',
                dateFin: '2027-05-03',
              });
            }}
          >
            Créer
          </Texte>
          <EtatRequete requete={liste}>{(g) => <Texte>{`[${g.join(', ')}]`}</Texte>}</EtatRequete>
        </>
      );
    }
    await monter(<MesGroupes />);
    expect(await screen.findByText('[Lisbonne]')).toBeTruthy();

    await fireEvent.press(screen.getByText('Créer'));
    expect(await screen.findByText('[Lisbonne, Porto]')).toBeTruthy();
    expect(lectures).toEqual({ groupes: 2, detail: 1 });
  });
});

describe('création du profil', () => {
  it('useCreerProfil relit l’utilisateur connecté', async () => {
    api.profil = null;
    function Creation() {
      const creer = useCreerProfil();
      return (
        <Texte
          onPress={() => {
            creer.mutate({ pseudo: 'zoe', prenom: null, bio: null });
          }}
        >
          Créer mon profil
        </Texte>
      );
    }
    await monter(
      <>
        <EcranMoi />
        <Creation />
      </>,
    );
    expect(await screen.findByText('voyageur_0a1b2c')).toBeTruthy();
    const avant = appelsMoi();

    await fireEvent.press(screen.getByText('Créer mon profil'));
    expect(await screen.findByText('zoe')).toBeTruthy();
    expect(appelsMoi()).toBeGreaterThan(avant);
  });
});

describe('rafraîchissement', () => {
  it('garde les données affichées si un rafraîchissement échoue', async () => {
    await monter(<EcranMoi />);
    expect(await screen.findByText('lea')).toBeTruthy();
    api.fetch.mockRejectedValue(new TypeError('Network request failed'));

    await act(tirerPourRafraichir);
    expect(screen.getByText('lea')).toBeTruthy();
    expect(screen.queryByText('Réessayer')).toBeNull();
  });

  it('tirer-pour-rafraîchir relit les données', async () => {
    await monter(<EcranMoi />);
    expect(await screen.findByText('lea')).toBeTruthy();
    const avant = appelsMoi();
    api.profil = {
      pseudo: 'lea_v',
      prenom: 'Léa',
      bio: null,
      centresInteret: [],
      paysVisites: 0,
      voyages: 0,
    };

    await act(tirerPourRafraichir);
    expect(await screen.findByText('lea_v')).toBeTruthy();
    expect(appelsMoi()).toBe(avant + 1);
  });

  it('relit les données périmées au retour au premier plan', async () => {
    const ecouteurs: ((etat: AppStateStatus) => void)[] = [];
    jest.spyOn(AppState, 'addEventListener').mockImplementation((_type, ecouteur) => {
      ecouteurs.push(ecouteur);
      return { remove: () => undefined };
    });
    await monter(<EcranMoi />);
    expect(await screen.findByText('lea')).toBeTruthy();
    const avant = appelsMoi();
    api.profil = {
      pseudo: 'lea_v',
      prenom: 'Léa',
      bio: null,
      centresInteret: [],
      paysVisites: 0,
      voyages: 0,
    };
    jest.spyOn(Date, 'now').mockReturnValue(Date.now() + 60_000); // données périmées

    await act(() => {
      for (const e of ecouteurs) e('background');
      for (const e of ecouteurs) e('active');
    });
    expect(await screen.findByText('lea_v')).toBeTruthy();
    expect(appelsMoi()).toBe(avant + 1);
  });
});

describe('session', () => {
  it('renouvelle un jeton d’accès expiré sans erreur affichée', async () => {
    await monter(<EcranMoi />);
    await screen.findByText('lea');
    api.accesValides.clear(); // le jeton d'accès a expiré

    await act(tirerPourRafraichir);
    expect(screen.queryByText('Authentification requise.')).toBeNull();
    expect(api.appels().slice(-3)).toEqual(['/auth/moi', '/auth/rafraichir', '/auth/moi']);
    expect(screen.getByText('lea')).toBeTruthy();
  });

  it('vide le cache à la déconnexion', async () => {
    const caches: QueryClient[] = [];
    function Espion({ surCache }: { surCache: (cache: QueryClient) => void }) {
      const cache = useQueryClient();
      const { deconnecter } = useSession();
      useEffect(() => {
        surCache(cache);
      }, [cache, surCache]);
      return (
        <Texte
          onPress={() => {
            void deconnecter();
          }}
        >
          Se déconnecter
        </Texte>
      );
    }
    await monter(
      <>
        <EcranMoi />
        <Espion
          surCache={(cache) => {
            caches.push(cache);
          }}
        />
      </>,
    );
    await screen.findByText('lea');
    const [ancien] = caches;
    expect(ancien?.getQueryData(cles.moi)).toBeTruthy();

    await fireEvent.press(screen.getByText('Se déconnecter'));
    expect(caches.at(-1)).not.toBe(ancien);
    expect(caches.at(-1)?.getQueryData(cles.moi)).toBeUndefined();
    expect(ancien?.getQueryData(cles.moi)).toBeUndefined();
  });
});
