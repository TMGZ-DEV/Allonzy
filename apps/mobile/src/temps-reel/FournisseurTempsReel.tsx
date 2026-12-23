import { type QueryClient, useQueryClient } from '@tanstack/react-query';
import { createContext, useContext, useEffect, useMemo } from 'react';
import type { ReactNode } from 'react';
import { AppState } from 'react-native';

import { URL_API } from '../config';
import { cles } from '../donnees/cles';
import {
  ajouterMessageAuCache,
  remplacerMessageAuCache,
  retirerMessageDuCache,
} from '../donnees/requetes';
import { useSession } from '../session/session';
import { ConnexionTempsReel, type FabriqueSocket, type RappelsTempsReel } from './connexion';

const ContexteTempsReel = createContext<ConnexionTempsReel | null>(null);

/** Mises à jour du cache des requêtes déclenchées par le temps réel. */
export function rappelsCache(cache: QueryClient): RappelsTempsReel {
  // Mot changé, message ou photo de plus ou de moins : le résumé de l'accueil est relu.
  const relireAccueil = (groupeId: string) => {
    void cache.invalidateQueries({ queryKey: cles.groupes.accueil(groupeId) });
  };
  return {
    accueilModifie: relireAccueil,
    // Des événements ont pu être manqués : on relit les données des groupes affichées.
    resynchroniser: () => {
      void cache.invalidateQueries({ queryKey: cles.groupes.tous });
    },
    // Plus membre : rien du groupe ne reste en cache ; un écran encore ouvert relit son
    // groupe et affiche le refus de l'API.
    groupeRetire: (groupeId) => {
      cache.removeQueries({ queryKey: cles.groupes.detail(groupeId), type: 'inactive' });
      void cache.invalidateQueries({ queryKey: cles.groupes.detail(groupeId) });
      void cache.invalidateQueries({ queryKey: cles.groupes.liste() });
    },
    // Ajouté par un administrateur : le groupe apparaît aussitôt dans « Mes groupes ».
    groupeAjoute: () => {
      void cache.invalidateQueries({ queryKey: cles.groupes.liste() });
    },
    // Nouveau message : il s'ajoute à la conversation affichée, sans relecture.
    messageRecu: (message) => {
      ajouterMessageAuCache(cache, message);
      relireAccueil(message.groupeId);
    },
    // Sondage voté : ses résultats se mettent à jour dans la conversation affichée.
    messageModifie: (message) => {
      remplacerMessageAuCache(cache, message);
    },
    // Message retiré par son auteur : il disparaît de la conversation affichée.
    messageSupprime: (groupeId, messageId) => {
      retirerMessageDuCache(cache, groupeId, messageId);
      relireAccueil(groupeId);
    },
    // Élément ajouté par un membre : la liste commune affichée est relue.
    listeModifiee: (groupeId) => {
      void cache.invalidateQueries({ queryKey: cles.groupes.listeCommune(groupeId) });
    },
    // Photo ajoutée ou supprimée (T07.6) par un membre : la galerie est relue, et la conversation,
    // dont les messages perdent la photo supprimée.
    galerieModifiee: (groupeId) => {
      void cache.invalidateQueries({ queryKey: cles.groupes.galerie(groupeId) });
      void cache.invalidateQueries({ queryKey: cles.groupes.messages(groupeId) });
      relireAccueil(groupeId);
    },
  };
}

export interface FournisseurTempsReelProps {
  children: ReactNode;
  /** Adresse de l'API (celle de la configuration par défaut). */
  urlApi?: string;
  /** Création du socket (serveur simulé dans les tests). */
  fabrique?: FabriqueSocket;
}

/**
 * Connexion temps réel de la session, à placer sous FournisseurDonnees : ouverte à la connexion,
 * fermée à la déconnexion, relancée au retour de l'app au premier plan.
 */
export function FournisseurTempsReel({
  children,
  urlApi = URL_API,
  fabrique,
}: FournisseurTempsReelProps) {
  const { connecte, client } = useSession();
  const cache = useQueryClient();
  // Créée au rendu sans rien ouvrir : l'effet l'ouvre, et la ferme à la déconnexion.
  const connexion = useMemo(
    () =>
      connecte
        ? new ConnexionTempsReel(
            urlApi,
            (renouveler) => client.jetonTempsReel(renouveler),
            rappelsCache(cache),
            fabrique,
          )
        : null,
    [connecte, client, cache, urlApi, fabrique],
  );

  useEffect(() => {
    if (!connexion) return;
    connexion.demarrer();
    const abonnement = AppState.addEventListener('change', (etat) => {
      if (etat === 'active') connexion.premierPlan();
    });
    return () => {
      abonnement.remove();
      connexion.fermer();
    };
  }, [connexion]);

  return <ContexteTempsReel.Provider value={connexion}>{children}</ContexteTempsReel.Provider>;
}

/** Reçoit en direct les nouveautés d'un groupe tant que l'écran qui l'appelle est affiché. */
export function useSalonGroupe(groupeId: string | undefined): void {
  const connexion = useContext(ContexteTempsReel);
  useEffect(() => {
    if (!connexion || !groupeId) return;
    return connexion.rejoindreGroupe(groupeId);
  }, [connexion, groupeId]);
}
