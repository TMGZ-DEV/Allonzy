import type {
  Connexion,
  CreationProfil,
  Inscription,
  ModificationProfil,
  MotDePasseOublie,
  SuppressionCompte,
  UtilisateurConnecte,
} from '@allonzy/shared';
import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';

import { type ClientApi, clientApi } from '../api';
import { effacerTelechargements } from '../galerie/telechargement';
import { oublierTriGalerie } from '../galerie/tri';
import { invitationEnAttente } from '../invitation/attente';
import { enregistrerAppareil, oublierDemandeNotifications } from '../notifications/appareil';

export interface Session {
  /** Client de l'API de la session : les requêtes de `donnees/` passent par lui. */
  client: ClientApi;
  /** Vrai quand l'API a refusé cette version de l'app (T16.3) : l'app doit être mise à jour. */
  miseAJourRequise: boolean;
  /** Vrai tant que la session stockée n'a pas été vérifiée au démarrage. */
  chargement: boolean;
  connecte: boolean;
  /**
   * Utilisateur connecté, lu à l'ouverture de la session ; null s'il n'a pas pu être lu
   * (hors ligne au démarrage).
   */
  utilisateur: UtilisateurConnecte | null;
  creerProfil: (profil: CreationProfil) => Promise<void>;
  /** Accepte les conditions d'utilisation lues (T15.8) puis lève la demande d'acceptation. */
  accepterConditions: (version: number) => Promise<void>;
  modifierProfil: (profil: ModificationProfil) => Promise<void>;
  /** Nouvel essai de lecture de l'utilisateur ; vrai si elle a réussi. */
  relireUtilisateur: () => Promise<boolean>;
  connecter: (identifiants: Connexion) => Promise<void>;
  /** Connexion avec le jeton d'identité Google ; le profil est à créer au premier passage. */
  connecterGoogle: (jetonIdentite: string) => Promise<void>;
  /** Connexion avec le jeton d'identité Apple (prénom seulement à la première autorisation). */
  connecterApple: (jetonIdentite: string, prenom: string | null) => Promise<void>;
  inscrire: (identifiants: Inscription) => Promise<void>;
  /** Mot de passe oublié : un lien est envoyé si un compte porte cet e-mail. */
  demanderReinitialisation: (demande: MotDePasseOublie) => Promise<void>;
  deconnecter: () => Promise<void>;
  /** Supprime le compte (T01.2) puis ferme la session sur ce téléphone. */
  supprimerCompte: (corps?: SuppressionCompte) => Promise<void>;
}

/** Lit l'utilisateur connecté ; null si le réseau manque (la session reste ouverte). */
async function lireUtilisateur(client: ClientApi): Promise<UtilisateurConnecte | null> {
  try {
    return await client.moi();
  } catch {
    return null;
  }
}

const ContexteSession = createContext<Session | null>(null);

export interface FournisseurSessionProps {
  children: ReactNode;
  /** Client de l'API (remplaçable dans les tests). */
  client?: ClientApi;
}

/** État de connexion partagé par la navigation, adossé aux jetons du client API. */
export function FournisseurSession({ children, client = clientApi }: FournisseurSessionProps) {
  const [chargement, setChargement] = useState(true);
  const [miseAJourRequise, setMiseAJourRequise] = useState(false);
  const [connecte, setConnecte] = useState(false);
  const [utilisateur, setUtilisateur] = useState<UtilisateurConnecte | null>(null);

  useEffect(() => {
    let actif = true;
    client.quandMiseAJourRequise(() => {
      if (actif) setMiseAJourRequise(true);
    });
    client.quandSessionPerdue(() => {
      // Comme à la déconnexion : l'invitation gardée ne doit pas servir au compte suivant.
      void invitationEnAttente.oublier().catch(() => undefined);
      oublierTriGalerie();
      oublierDemandeNotifications();
      if (actif) setConnecte(false);
    });
    void client
      .restaurer()
      .catch(() => false)
      .then(async (restauree) => {
        const lu = restauree ? await lireUtilisateur(client) : null;
        if (!actif) return;
        setUtilisateur(lu);
        setConnecte(restauree);
        setChargement(false);
      });
    return () => {
      actif = false;
    };
  }, [client]);

  // Session ouverte (connexion ou démarrage) : ce téléphone reçoit les notifications du compte,
  // s'il les a déjà autorisées. La question elle-même attend l'ouverture d'un groupe (T11.0).
  useEffect(() => {
    if (connecte) void enregistrerAppareil(client);
  }, [connecte, client]);

  const session = useMemo<Session>(
    () => ({
      client,
      miseAJourRequise,
      chargement,
      connecte,
      utilisateur,
      connecter: async (identifiants) => {
        await client.connecter(identifiants);
        setUtilisateur(await lireUtilisateur(client));
        setConnecte(true);
      },
      connecterGoogle: async (jetonIdentite) => {
        await client.connecterGoogle(jetonIdentite);
        setUtilisateur(await lireUtilisateur(client));
        setConnecte(true);
      },
      connecterApple: async (jetonIdentite, prenom) => {
        await client.connecterApple(jetonIdentite, prenom);
        setUtilisateur(await lireUtilisateur(client));
        setConnecte(true);
      },
      inscrire: async (identifiants) => {
        await client.inscrire(identifiants);
        setUtilisateur(await lireUtilisateur(client));
        setConnecte(true);
      },
      demanderReinitialisation: (demande) => client.demanderReinitialisation(demande),
      relireUtilisateur: async () => {
        const lu = await lireUtilisateur(client);
        setUtilisateur(lu);
        return lu !== null;
      },
      accepterConditions: async (version) => {
        await client.accepterConditions(version);
        setUtilisateur((avant) => (avant ? { ...avant, conditionsAcceptees: true } : avant));
      },
      creerProfil: async (profil) => {
        const cree = await client.creerProfil(profil);
        setUtilisateur((avant) => (avant ? { ...avant, ...cree, profilCree: true } : avant));
      },
      modifierProfil: async (profil) => {
        const modifie = await client.modifierProfil(profil);
        setUtilisateur((avant) => (avant ? { ...avant, ...modifie } : avant));
      },
      deconnecter: async () => {
        try {
          await client.deconnecter();
        } finally {
          // Une invitation gardée ne doit pas servir au compte suivant sur ce téléphone.
          await invitationEnAttente.oublier().catch(() => undefined);
          effacerTelechargements();
          oublierTriGalerie();
          oublierDemandeNotifications();
          setConnecte(false);
          setUtilisateur(null);
        }
      },
      supprimerCompte: async (corps) => {
        await client.supprimerCompte(corps);
        await invitationEnAttente.oublier().catch(() => undefined);
        effacerTelechargements();
        oublierTriGalerie();
        oublierDemandeNotifications();
        setConnecte(false);
        setUtilisateur(null);
      },
    }),
    [chargement, connecte, utilisateur, client, miseAJourRequise],
  );
  return <ContexteSession.Provider value={session}>{children}</ContexteSession.Provider>;
}

export function useSession(): Session {
  const session = useContext(ContexteSession);
  if (!session) {
    throw new Error('useSession doit être appelé sous FournisseurSession.');
  }
  return session;
}
