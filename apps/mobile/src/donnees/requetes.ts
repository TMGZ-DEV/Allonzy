import {
  type AccueilGroupe,
  ajouterMessage,
  CODE_REVOCATION_APPLE_REQUISE,
  type AjoutDisponibilite,
  type AjoutElement,
  type AjoutMembre,
  type CreationDepense,
  type CreationGroupe,
  type CreationProfil,
  type CreationActivite,
  type CreationProposition,
  type EnvoiMessage,
  type EnvoiPhotoGalerie,
  type Galerie,
  type PhotoGalerie,
  type Groupe,
  MINIATURE_TAILLE_MAX,
  PHOTO_TAILLE_MAX,
  type ListeCommune,
  nomPays,
  type Position,
  type ListePersonnelle,
  ordonnerElements,
  type ListeMessages,
  type Message,
  remplacerMessage,
  retirerMessage,
  type VoteSondage,
  type VuGroupe,
  type ModificationActivite,
  type ModificationDepense,
  type ModificationCentresInteret,
  type ModificationProfil,
  type NouveauRemboursement,
  type SuppressionCompte,
  type TriGalerie,
} from '@allonzy/shared';
import {
  type InfiniteData,
  type QueryClient,
  skipToken,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { useCallback, useRef, useState } from 'react';

import { ErreurClientApi } from '../api';
import { lireFichier, MESSAGE_TAILLE, type Refus } from '../galerie/preparation';
import { reduirePhoto } from '../photos/reduction';
import { telechargerEtPartager } from '../galerie/telechargement';
import { useSession } from '../session/session';
import { cles } from './cles';

/**
 * Requêtes et modifications de l'API, une fonction par besoin d'écran. Chaque modification
 * invalide les clés qu'elle rend périmées (modèle : `useCreerProfil`).
 */

/**
 * Utilisateur connecté, relu à l'API quand il est périmé ; celui de la session s'affiche
 * en attendant, sans écran de chargement.
 */
export function useMoi() {
  const { client, utilisateur } = useSession();
  return useQuery({
    queryKey: cles.moi,
    queryFn: () => client.moi(),
    placeholderData: utilisateur ?? undefined,
  });
}

/** Suppression du compte (T01.2) : la session se ferme, le cache est vidé à la déconnexion. */
/**
 * Suppression du compte. `corpsApple` donne le corps à renvoyer si l'API exige une connexion
 * Apple (compte relié à Apple, T15.7) : `corpsSuppressionApple` de la connexion Apple.
 */
export function useSupprimerCompte(corpsApple: () => Promise<SuppressionCompte>) {
  const { supprimerCompte } = useSession();
  return useMutation({
    mutationFn: async () => {
      try {
        await supprimerCompte();
      } catch (err) {
        // Compte relié à Apple : l'API attend une connexion Apple pour révoquer l'accès (T15.7).
        if (!(err instanceof ErreurClientApi) || err.code !== CODE_REVOCATION_APPLE_REQUISE) {
          throw err;
        }
        await supprimerCompte(await corpsApple());
      }
    },
  });
}

/** Export de mes données (T15.7), lu à la demande et jamais gardé en cache. */
export function useExporterDonnees() {
  const { client } = useSession();
  return useMutation({ mutationFn: () => client.exporterDonnees() });
}

/** Acceptation des conditions d'utilisation (T15.8) : met à jour la session puis l'utilisateur. */
export function useAccepterConditions() {
  const { accepterConditions } = useSession();
  const client = useQueryClient();
  return useMutation({
    mutationFn: (version: number) => accepterConditions(version),
    onSuccess: () => client.invalidateQueries({ queryKey: cles.moi }),
  });
}

/** Création du profil : met à jour la session puis rafraîchit l'utilisateur connecté. */
export function useCreerProfil() {
  const { creerProfil } = useSession();
  const client = useQueryClient();
  return useMutation({
    mutationFn: (profil: CreationProfil) => creerProfil(profil),
    onSuccess: () => client.invalidateQueries({ queryKey: cles.moi }),
  });
}

/**
 * Modification du profil : met à jour la session, puis relit l'utilisateur connecté et
 * les listes de membres où figure son pseudo.
 */
export function useModifierProfil() {
  const { modifierProfil } = useSession();
  const client = useQueryClient();
  return useMutation({
    mutationFn: (profil: ModificationProfil) => modifierProfil(profil),
    onSuccess: () =>
      Promise.all([
        client.invalidateQueries({ queryKey: cles.moi }),
        client.invalidateQueries({ queryKey: cles.groupes.tous }),
      ]),
  });
}

/** Centres d'intérêts (T01.3) : la sélection complète remplace la précédente, puis « moi » est relu. */
export function useModifierCentresInteret() {
  const { client: api } = useSession();
  const client = useQueryClient();
  return useMutation({
    mutationFn: (corps: ModificationCentresInteret) => api.modifierCentresInteret(corps),
    onSuccess: () => client.invalidateQueries({ queryKey: cles.moi }),
  });
}

/** « Mes groupes » : groupes dont l'utilisateur connecté est membre actif. */
export function useMesGroupes() {
  const { client: api } = useSession();
  return useQuery({ queryKey: cles.groupes.liste(), queryFn: () => api.mesGroupes() });
}

/** Création d'un groupe : « Mes groupes » est à relire. */
export function useCreerGroupe() {
  const { client: api } = useSession();
  const client = useQueryClient();
  return useMutation({
    mutationFn: (groupe: CreationGroupe) => api.creerGroupe(groupe),
    onSuccess: () => client.invalidateQueries({ queryKey: cles.groupes.liste() }),
  });
}

/** Rejoindre un groupe par lien d'invitation : « Mes groupes » est à relire. */
export function useAccepterInvitation() {
  const { client: api } = useSession();
  const client = useQueryClient();
  return useMutation({
    mutationFn: (code: string) => api.accepterInvitation(code),
    onSuccess: () => client.invalidateQueries({ queryKey: cles.groupes.liste() }),
  });
}

/** Nouveau lien d'invitation du groupe (7 jours) ; l'ancien ne vaut plus. */
export function useGenererInvitation(groupeId: string) {
  const { client: api } = useSession();
  return useMutation({ mutationFn: () => api.genererInvitation(groupeId) });
}

/** Un groupe de l'utilisateur, pris dans « Mes groupes » ; absent tant que la liste n'est pas lue. */
export function useGroupe(groupeId: string): Groupe | undefined {
  return useMesGroupes().data?.find((g) => g.id === groupeId);
}

/** Résumé de l'accueil du groupe : mot manuscrit, messages non lus, nombre de photos. */
export function useAccueil(groupeId: string) {
  const { client: api } = useSession();
  return useQuery({
    queryKey: cles.groupes.accueil(groupeId),
    queryFn: () => api.accueil(groupeId),
  });
}

/**
 * Marque les messages ou les photos comme vus. L'accueil en cache retombe à zéro aussitôt ; un
 * échec est sans suite : le compteur reste, et la prochaine visite le remettra à zéro.
 */
export function useMarquerVu(groupeId: string) {
  const { client: api } = useSession();
  const client = useQueryClient();
  return useMutation({
    mutationFn: (quoi: VuGroupe['quoi']) => api.marquerVu(groupeId, { quoi }),
    onSuccess: (_reponse, quoi) => {
      client.setQueryData<AccueilGroupe>(cles.groupes.accueil(groupeId), (accueil) =>
        accueil
          ? { ...accueil, [quoi === 'messages' ? 'messagesNonLus' : 'nouvellesPhotos']: 0 }
          : accueil,
      );
      // Une relecture partie avant ce « vu » ramènerait l'ancien compteur : elle est refaite.
      void client.invalidateQueries({ queryKey: cles.groupes.accueil(groupeId) });
    },
  });
}

/** Mot manuscrit du groupe, modifiable par tous ses membres ; les autres le reçoivent en direct. */
export function useChangerMot(groupeId: string) {
  const { client: api } = useSession();
  const client = useQueryClient();
  return useMutation({
    mutationFn: (mot: string) => api.changerMot(groupeId, { mot }),
    onSuccess: (accueil) => {
      client.setQueryData(cles.groupes.accueil(groupeId), accueil);
    },
  });
}

/** Membres actifs du groupe, l'administrateur en tête. */
export function useMembres(groupeId: string) {
  const { client: api } = useSession();
  return useQuery({
    queryKey: cles.groupes.membres(groupeId),
    queryFn: () => api.membres(groupeId),
  });
}

/** Ajout d'un membre par pseudo : le détail du groupe (ses membres) est à relire. */
export function useAjouterMembre(groupeId: string) {
  const { client: api } = useSession();
  const client = useQueryClient();
  return useMutation({
    mutationFn: (ajout: AjoutMembre) => api.ajouterMembre(groupeId, ajout),
    onSuccess: () => client.invalidateQueries({ queryKey: cles.groupes.detail(groupeId) }),
  });
}

/** Retrait d'un membre par l'admin : membres et soldes du groupe (sous le détail) sont à relire. */
export function useRetirerMembre(groupeId: string) {
  const { client: api } = useSession();
  const client = useQueryClient();
  return useMutation({
    mutationFn: (utilisateurId: string) => api.retirerMembre(groupeId, utilisateurId),
    onSuccess: () => client.invalidateQueries({ queryKey: cles.groupes.detail(groupeId) }),
  });
}

/**
 * Transfert du rôle d'administrateur (T02.7) : les rôles changent dans la liste des membres
 * (sous le détail) et dans « Mes groupes ».
 */
export function useTransfererAdmin(groupeId: string) {
  const { client: api } = useSession();
  const client = useQueryClient();
  return useMutation({
    mutationFn: (utilisateurId: string) => api.transfererAdmin(groupeId, { utilisateurId }),
    onSuccess: () =>
      Promise.all([
        client.invalidateQueries({ queryKey: cles.groupes.detail(groupeId) }),
        client.invalidateQueries({ queryKey: cles.groupes.liste() }),
      ]),
  });
}

/**
 * Départ du groupe : il sort de « Mes groupes ». Les données du groupe encore affichées ne sont
 * pas relues (l'API les refuserait) ; l'écran ramène aussitôt à la liste.
 */
export function useQuitterGroupe(groupeId: string) {
  const { client: api } = useSession();
  const client = useQueryClient();
  return useMutation({
    mutationFn: () => api.quitterGroupe(groupeId),
    onSuccess: () => {
      client.removeQueries({ queryKey: cles.groupes.detail(groupeId), type: 'inactive' });
      void client.invalidateQueries({ queryKey: cles.groupes.liste() });
    },
  });
}

/** Dépenses du groupe, la plus récente d'abord, avec la devise du groupe. */
export function useDepenses(groupeId: string) {
  const { client: api } = useSession();
  return useQuery({
    queryKey: cles.groupes.depenses(groupeId),
    queryFn: () => api.depenses(groupeId),
  });
}

/** Solde de chaque membre du groupe, relu après chaque nouvelle dépense (clé sous les dépenses). */
export function useSoldes(groupeId: string) {
  const { client: api } = useSession();
  return useQuery({
    queryKey: cles.groupes.soldes(groupeId),
    queryFn: () => api.soldes(groupeId),
  });
}

/** Qui doit combien à qui, relu avec les soldes après chaque changement de dépense. */
export function useRemboursements(groupeId: string) {
  const { client: api } = useSession();
  return useQuery({
    queryKey: cles.groupes.remboursements(groupeId),
    queryFn: () => api.remboursements(groupeId),
  });
}

/** Une dépense du groupe, avec la part de chaque participant. */
export function useDepense(groupeId: string, depenseId: string) {
  const { client: api } = useSession();
  return useQuery({
    queryKey: cles.groupes.depense(groupeId, depenseId),
    queryFn: () => api.depense(groupeId, depenseId),
  });
}

/** Création d'une dépense : la liste des dépenses du groupe est à relire. */
export function useCreerDepense(groupeId: string) {
  const { client: api } = useSession();
  const client = useQueryClient();
  return useMutation({
    mutationFn: (depense: CreationDepense) => api.creerDepense(groupeId, depense),
    onSuccess: () => client.invalidateQueries({ queryKey: cles.groupes.depenses(groupeId) }),
  });
}

/** Liste commune du groupe, la même pour tous ses membres (T06.3). */
export function useListeCommune(groupeId: string) {
  const { client: api } = useSession();
  return useQuery({
    queryKey: cles.groupes.listeCommune(groupeId),
    queryFn: () => api.listeCommune(groupeId),
  });
}

/**
 * Ajout d'un élément à la liste commune (T06.1) : il apparaît aussitôt dans la liste en cache,
 * puis la liste est relue (ajouts des autres membres arrivés entre-temps).
 */
export function useAjouterElement(groupeId: string) {
  const { client: api } = useSession();
  const client = useQueryClient();
  const cle = cles.groupes.listeCommune(groupeId);
  return useMutation({
    mutationFn: (element: AjoutElement) => api.ajouterElement(groupeId, element),
    onSuccess: (element) => {
      client.setQueryData<ListeCommune>(cle, (liste) =>
        liste && !liste.elements.some((e) => e.id === element.id)
          ? { ...liste, elements: [...liste.elements, element] }
          : liste,
      );
      // Sans attendre la relecture : le champ se libère dès l'élément enregistré.
      void client.invalidateQueries({ queryKey: cle });
    },
  });
}

/**
 * Retrait d'un élément de la liste commune (T06.2) : il disparaît aussitôt de la liste en cache,
 * puis la liste est relue. Un élément déjà retiré par un autre membre compte comme retiré.
 */
export function useRetirerElement(groupeId: string) {
  const { client: api } = useSession();
  const client = useQueryClient();
  const cle = cles.groupes.listeCommune(groupeId);
  return useMutation({
    mutationFn: async (elementId: string) => {
      try {
        await api.retirerElement(groupeId, elementId);
      } catch (err) {
        if (!(err instanceof ErreurClientApi) || err.code !== 'ELEMENT_INTROUVABLE') throw err;
      }
    },
    onSuccess: (_, elementId) => {
      client.setQueryData<ListeCommune>(cle, (liste) =>
        liste ? { ...liste, elements: liste.elements.filter((e) => e.id !== elementId) } : liste,
      );
      void client.invalidateQueries({ queryKey: cle });
    },
  });
}

/**
 * Coche ou décoche un élément de la liste commune (T06.5) : l'élément renvoyé remplace l'ancien
 * dans la liste en cache, remise dans l'ordre (cochés en bas), puis la liste est relue.
 */
export function useCocherElement(groupeId: string) {
  const { client: api } = useSession();
  const client = useQueryClient();
  const cle = cles.groupes.listeCommune(groupeId);
  return useMutation({
    mutationFn: ({ elementId, fait }: { elementId: string; fait: boolean }) =>
      api.cocherElement(groupeId, elementId, { fait }),
    onSuccess: (element) => {
      client.setQueryData<ListeCommune>(cle, (liste) =>
        liste
          ? {
              ...liste,
              elements: ordonnerElements(
                liste.elements.map((e) => (e.id === element.id ? element : e)),
              ),
            }
          : liste,
      );
      void client.invalidateQueries({ queryKey: cle });
    },
  });
}

/** Réglage « couper les notifications de ce groupe » du membre connecté (T11.0). */
export function useReglageNotifications(groupeId: string) {
  const { client: api } = useSession();
  return useQuery({
    queryKey: cles.groupes.notifications(groupeId),
    queryFn: () => api.reglageNotifications(groupeId),
  });
}

/** Coupe ou rallume les notifications du groupe ; le réglage rendu par l'API remplace le cache. */
export function useReglerNotifications(groupeId: string) {
  const { client: api } = useSession();
  const client = useQueryClient();
  return useMutation({
    mutationFn: (coupees: boolean) => api.reglerNotifications(groupeId, { coupees }),
    onSuccess: (reglage) => client.setQueryData(cles.groupes.notifications(groupeId), reglage),
  });
}

/** Liste personnelle de l'utilisateur connecté (T06.4), la même depuis chaque groupe et le profil. */
export function useListePersonnelle() {
  const { client: api } = useSession();
  return useQuery({ queryKey: cles.listePersonnelle, queryFn: () => api.listePersonnelle() });
}

/** Ajout d'un élément à la liste personnelle : il apparaît aussitôt dans la liste en cache. */
export function useAjouterElementPersonnel() {
  const { client: api } = useSession();
  const client = useQueryClient();
  return useMutation({
    mutationFn: (element: AjoutElement) => api.ajouterElementPersonnel(element),
    onSuccess: (element) => {
      client.setQueryData<ListePersonnelle>(cles.listePersonnelle, (liste) =>
        liste && !liste.elements.some((e) => e.id === element.id)
          ? { elements: ordonnerElements([...liste.elements, element]) }
          : liste,
      );
    },
  });
}

/**
 * Retrait d'un élément de la liste personnelle : il disparaît aussitôt de la liste en cache. Déjà
 * retiré (depuis un autre téléphone) : compte comme retiré.
 */
export function useRetirerElementPersonnel() {
  const { client: api } = useSession();
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (elementId: string) => {
      try {
        await api.retirerElementPersonnel(elementId);
      } catch (err) {
        if (!(err instanceof ErreurClientApi) || err.code !== 'ELEMENT_INTROUVABLE') throw err;
      }
    },
    onSuccess: (_, elementId) => {
      client.setQueryData<ListePersonnelle>(cles.listePersonnelle, (liste) =>
        liste ? { elements: liste.elements.filter((e) => e.id !== elementId) } : liste,
      );
    },
  });
}

/** Coche ou décoche un élément de la liste personnelle, remis dans l'ordre (cochés en bas). */
export function useCocherElementPersonnel() {
  const { client: api } = useSession();
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ elementId, fait }: { elementId: string; fait: boolean }) =>
      api.cocherElementPersonnel(elementId, { fait }),
    onSuccess: (element) => {
      client.setQueryData<ListePersonnelle>(cles.listePersonnelle, (liste) =>
        liste
          ? {
              elements: ordonnerElements(
                liste.elements.map((e) => (e.id === element.id ? element : e)),
              ),
            }
          : liste,
      );
    },
  });
}

/** Carte des activités et propositions du groupe (T10.1) : les lieux sont localisés par l'API. */
export function useCarte(groupeId: string) {
  const { client: api } = useSession();
  return useQuery({
    queryKey: cles.groupes.carte(groupeId),
    queryFn: () => api.carte(groupeId),
  });
}

/** Trajets entre activités consécutives du calendrier (T10.2) : calculés par l'API. */
export function useTrajets(groupeId: string) {
  const { client: api } = useSession();
  return useQuery({
    queryKey: cles.groupes.trajets(groupeId),
    queryFn: () => api.trajets(groupeId),
  });
}

/** Recherche de lieux gardée en mémoire : la même ne repart pas vers OpenStreetMap. */
function useRechercheLieux(groupeId: string) {
  const { client: api } = useSession();
  const client = useQueryClient();
  return (texte: string) =>
    client.query({
      queryKey: cles.lieux.recherche(groupeId, texte),
      queryFn: () => api.chercherLieux(groupeId, texte),
      staleTime: Infinity,
      retry: false,
    });
}

/** Recherche de lieux lancée par l'utilisateur (US21). */
export function useChercherLieux(groupeId: string) {
  const rechercher = useRechercheLieux(groupeId);
  return useMutation({ mutationFn: rechercher });
}

/**
 * Où ouvrir la carte pour choisir un lieu (US21) : sur le lieu déjà saisi, sinon sur la ville du
 * groupe, sinon sur son pays ; null si rien n'est trouvé.
 */
export function useCadrageLieu(groupeId: string, lieu: string, actif: boolean) {
  const rechercher = useRechercheLieux(groupeId);
  const groupes = useMesGroupes();
  const groupe = groupes.data?.find((g) => g.id === groupeId);
  const textes = [lieu.trim(), groupe?.ville, groupe && nomPays(groupe.paysCode)].filter(
    (texte): texte is string => Boolean(texte),
  );
  return useQuery({
    queryKey: cles.lieux.cadrage(groupeId, textes),
    queryFn: async () => {
      for (const texte of textes) {
        const [premier] = (await rechercher(texte)).lieux;
        if (premier) return premier.emprise;
      }
      return null;
    },
    enabled: actif && !groupes.isPending,
    staleTime: Infinity,
    // Une panne n'empêche pas de choisir : la carte s'ouvre sur le monde, sans faire attendre.
    retry: false,
  });
}

/** Adresse d'un point touché sur la carte (US21) ; null : rien à chercher. */
export function useAdresse(groupeId: string, position: Position | null) {
  const { client: api } = useSession();
  return useQuery({
    queryKey: cles.lieux.adresse(groupeId, position),
    queryFn: position ? () => api.adresse(groupeId, position) : skipToken,
    staleTime: Infinity,
    retry: false,
  });
}

/** Activités du calendrier commun du groupe, dans l'ordre chronologique (T08.1). */
export function useActivites(groupeId: string) {
  const { client: api } = useSession();
  return useQuery({
    queryKey: cles.groupes.activites(groupeId),
    queryFn: () => api.activites(groupeId),
  });
}

/** Nouvelle activité du calendrier : la liste du groupe est à relire. */
export function useCreerActivite(groupeId: string) {
  const { client: api } = useSession();
  const client = useQueryClient();
  return useMutation({
    mutationFn: (activite: CreationActivite) => api.creerActivite(groupeId, activite),
    onSuccess: () => client.invalidateQueries({ queryKey: cles.groupes.activites(groupeId) }),
  });
}

/**
 * Modification d'une activité (T08.3) : le calendrier est relu, même en cas d'échec (une activité
 * retirée entre-temps par un autre membre disparaît alors de l'écran).
 */
export function useModifierActivite(groupeId: string, activiteId: string) {
  const { client: api } = useSession();
  const client = useQueryClient();
  return useMutation({
    mutationFn: (activite: ModificationActivite) =>
      api.modifierActivite(groupeId, activiteId, activite),
    onSettled: () => client.invalidateQueries({ queryKey: cles.groupes.activites(groupeId) }),
  });
}

/**
 * Retrait d'une activité du calendrier (T08.2) : le calendrier est relu, même en cas d'échec
 * (une activité déjà retirée par un autre membre disparaît alors de l'écran).
 */
export function useSupprimerActivite(groupeId: string) {
  const { client: api } = useSession();
  const client = useQueryClient();
  return useMutation({
    mutationFn: (activiteId: string) => api.supprimerActivite(groupeId, activiteId),
    onSettled: () => client.invalidateQueries({ queryKey: cles.groupes.activites(groupeId) }),
  });
}

/** Disponibilités des membres actifs du groupe, dans l'ordre chronologique (T09.1). */
export function useDisponibilites(groupeId: string) {
  const { client: api } = useSession();
  return useQuery({
    queryKey: cles.groupes.disponibilites(groupeId),
    queryFn: () => api.disponibilites(groupeId),
  });
}

/**
 * Meilleurs créneaux du groupe (T09.3). Leur clé est sous celle des disponibilités : un ajout ou un
 * retrait, qui invalide celle-ci, relit aussi le classement.
 */
export function useCreneaux(groupeId: string, dureeMin: number) {
  const { client: api } = useSession();
  return useQuery({
    queryKey: [...cles.groupes.disponibilites(groupeId), 'creneaux', dureeMin],
    queryFn: () => api.creneaux(groupeId, dureeMin),
  });
}

/** Nouvelle disponibilité du membre connecté : la liste du groupe est à relire. */
export function useAjouterDisponibilite(groupeId: string) {
  const { client: api } = useSession();
  const client = useQueryClient();
  return useMutation({
    mutationFn: (disponibilite: AjoutDisponibilite) =>
      api.ajouterDisponibilite(groupeId, disponibilite),
    onSuccess: () => client.invalidateQueries({ queryKey: cles.groupes.disponibilites(groupeId) }),
  });
}

/**
 * Retrait d'une de mes disponibilités (T09.2) : la liste est relue, même en cas d'échec (une
 * disponibilité déjà retirée depuis un autre appareil disparaît alors de l'écran).
 */
export function useRetirerDisponibilite(groupeId: string) {
  const { client: api } = useSession();
  const client = useQueryClient();
  return useMutation({
    mutationFn: (disponibiliteId: string) => api.retirerDisponibilite(groupeId, disponibiliteId),
    onSettled: () => client.invalidateQueries({ queryKey: cles.groupes.disponibilites(groupeId) }),
  });
}

/** Propositions d'activité du groupe, la plus récente d'abord (T05.1). */
export function usePropositions(groupeId: string) {
  const { client: api } = useSession();
  return useQuery({
    queryKey: cles.groupes.propositions(groupeId),
    queryFn: () => api.propositions(groupeId),
  });
}

/** Nouvelle proposition d'activité : la liste du groupe est à relire. */
export function useCreerProposition(groupeId: string) {
  const { client: api } = useSession();
  const client = useQueryClient();
  return useMutation({
    mutationFn: (proposition: CreationProposition) => api.creerProposition(groupeId, proposition),
    onSuccess: () => client.invalidateQueries({ queryKey: cles.groupes.propositions(groupeId) }),
  });
}

/**
 * Suppression d'une proposition d'activité (T05.2) : la liste du groupe est relue, même en cas
 * d'échec (une proposition déjà supprimée par un autre membre disparaît alors de l'écran).
 */
export function useSupprimerProposition(groupeId: string) {
  const { client: api } = useSession();
  const client = useQueryClient();
  return useMutation({
    mutationFn: (propositionId: string) => api.supprimerProposition(groupeId, propositionId),
    onSettled: () => client.invalidateQueries({ queryKey: cles.groupes.propositions(groupeId) }),
  });
}

/** Modification d'une dépense : la liste, son détail et les soldes sont à relire. */
export function useModifierDepense(groupeId: string, depenseId: string) {
  const { client: api } = useSession();
  const client = useQueryClient();
  return useMutation({
    mutationFn: (depense: ModificationDepense) => api.modifierDepense(groupeId, depenseId, depense),
    onSuccess: () => client.invalidateQueries({ queryKey: cles.groupes.depenses(groupeId) }),
  });
}

/**
 * Remboursement marqué effectué (T04.7) : soldes et remboursements (sous la liste des dépenses)
 * sont relus, même en cas d'échec (un remboursement déjà marqué par l'autre personne disparaît).
 */
export function useRembourser(groupeId: string) {
  const { client: api } = useSession();
  const client = useQueryClient();
  return useMutation({
    mutationFn: (remboursement: NouveauRemboursement) => api.rembourser(groupeId, remboursement),
    onSettled: () => client.invalidateQueries({ queryKey: cles.groupes.depenses(groupeId) }),
  });
}

/**
 * Suppression d'une dépense : son détail est oublié (le relire répondrait 404 à l'écran qui
 * se ferme), la liste et les soldes sont à relire.
 */
export function useSupprimerDepense(groupeId: string, depenseId: string) {
  const { client: api } = useSession();
  const client = useQueryClient();
  const detail = cles.groupes.depense(groupeId, depenseId);
  return useMutation({
    mutationFn: () => api.supprimerDepense(groupeId, depenseId),
    onSuccess: () => {
      client.removeQueries({ queryKey: detail, exact: true });
      return client.invalidateQueries({
        queryKey: cles.groupes.depenses(groupeId),
        // Toutes les clés sous la liste (liste, soldes, autres détails) sauf ce détail supprimé.
        predicate: (requete) => requete.queryKey[detail.length - 1] !== depenseId,
      });
    },
  });
}

/** URL de lecture des photos valables 5 minutes : la galerie et la conversation sont relues avant. */
const RELECTURE_GALERIE_MS = 4 * 60 * 1000;

/** Conversation en cache : pages de l'API, la plus récente d'abord. Paramètre : `avant`. */
type PagesMessages = InfiniteData<ListeMessages, string | undefined>;

/**
 * Conversation du groupe (T03.2) : les derniers messages, puis les plus anciens page par page
 * avec `fetchNextPage`, complétés en direct. `data.messages` : du plus ancien au plus récent.
 * Un rafraîchissement relit les pages chargées à la suite, sans trou.
 */
export function useMessages(groupeId: string) {
  const { client: api } = useSession();
  return useInfiniteQuery({
    queryKey: cles.groupes.messages(groupeId),
    queryFn: ({ pageParam }) => api.messages(groupeId, pageParam),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (page) => (page.plusAnciens ? page.messages[0]?.id : undefined),
    select: (donnees) => ({
      messages: [...donnees.pages].reverse().flatMap((page) => page.messages),
    }),
    // Photos (T03.5) : leurs URL de lecture valent 5 minutes, la conversation est relue avant.
    refetchInterval: (requete) =>
      requete.state.data?.pages.some((page) => page.messages.some((m) => m.photo))
        ? RELECTURE_GALERIE_MS
        : false,
  });
}

/**
 * Ajoute un message à la conversation en cache (page la plus récente), sans le doubler : il
 * arrive par la réponse de l'envoi et par le temps réel, dans un ordre quelconque. Sans
 * conversation en cache, rien à faire : elle sera lue à l'ouverture de l'onglet.
 */
export function ajouterMessageAuCache(client: QueryClient, message: Message): void {
  client.setQueryData<PagesMessages>(cles.groupes.messages(message.groupeId), (donnees) => {
    const [recente, ...anciennes] = donnees?.pages ?? [];
    if (!donnees || !recente) return donnees;
    if (anciennes.some((page) => page.messages.some((m) => m.id === message.id))) return donnees;
    return {
      ...donnees,
      pages: [{ ...recente, messages: ajouterMessage(recente.messages, message) }, ...anciennes],
    };
  });
}

/** Remplace un message de la conversation en cache (sondage voté, T03.4), où qu'il soit. */
export function remplacerMessageAuCache(client: QueryClient, message: Message): void {
  client.setQueryData<PagesMessages>(cles.groupes.messages(message.groupeId), (donnees) =>
    donnees
      ? {
          ...donnees,
          pages: donnees.pages.map((page) => ({
            ...page,
            messages: remplacerMessage(page.messages, message),
          })),
        }
      : donnees,
  );
}

/** Retire un message de la conversation en cache (supprimé par son auteur, T03.3), où qu'il soit. */
export function retirerMessageDuCache(
  client: QueryClient,
  groupeId: string,
  messageId: string,
): void {
  client.setQueryData<PagesMessages>(cles.groupes.messages(groupeId), (donnees) =>
    donnees
      ? {
          ...donnees,
          pages: donnees.pages.map((page) => ({
            ...page,
            messages: retirerMessage(page.messages, messageId),
          })),
        }
      : donnees,
  );
}

/**
 * Retrait d'un de ses messages (T03.3) : il quitte aussitôt la conversation en cache, et aussi
 * s'il était déjà retiré (404, depuis un autre appareil).
 */
export function useSupprimerMessage(groupeId: string) {
  const { client: api } = useSession();
  const client = useQueryClient();
  return useMutation({
    mutationFn: (messageId: string) => api.supprimerMessage(groupeId, messageId),
    onSuccess: (_rien, messageId) => {
      retirerMessageDuCache(client, groupeId, messageId);
    },
    onError: (err, messageId) => {
      if (err instanceof ErreurClientApi && err.statut === 404) {
        retirerMessageDuCache(client, groupeId, messageId);
      }
    },
  });
}

/** Vote à un sondage : ses résultats se mettent à jour aussitôt dans la conversation en cache. */
export function useVoterSondage(groupeId: string) {
  const { client: api } = useSession();
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ messageId, ...vote }: VoteSondage & { messageId: string }) =>
      api.voterSondage(groupeId, messageId, vote),
    onSuccess: (message) => {
      remplacerMessageAuCache(client, message);
    },
  });
}

/** Envoi d'un message : il rejoint aussitôt la conversation en cache. */
export function useEnvoyerMessage(groupeId: string) {
  const { client: api } = useSession();
  const client = useQueryClient();
  return useMutation({
    mutationFn: (message: EnvoiMessage) => api.envoyerMessage(groupeId, message),
    onSuccess: (message) => {
      ajouterMessageAuCache(client, message);
    },
  });
}

/**
 * Tirer-pour-rafraîchir : `rafraichissement` ne reflète que le geste de l'utilisateur,
 * pas les rafraîchissements de fond (retour au premier plan).
 */
export function useTirerPourRafraichir(relancer: () => Promise<unknown>) {
  const [rafraichissement, setRafraichissement] = useState(false);
  const rafraichir = useCallback(() => {
    setRafraichissement(true);
    void relancer().finally(() => {
      setRafraichissement(false);
    });
  }, [relancer]);
  return { rafraichissement, rafraichir };
}

/** Galerie photo du groupe, dans l'ordre choisi (T07.7) ; par défaut, les plus récentes d'abord. */
export function useGalerie(groupeId: string, tri: TriGalerie) {
  const { client: api } = useSession();
  return useQuery({
    // Sous la clé de la galerie : ajouts, suppressions et temps réel invalident tous les tris.
    queryKey: [...cles.groupes.galerie(groupeId), tri.tri, tri.ordre],
    queryFn: () => api.galerie(groupeId, tri),
    // Changer de tri garde la grille affichée jusqu'à l'arrivée du nouvel ordre ; jamais celle
    // d'un autre groupe.
    placeholderData: (precedente, requete) =>
      requete?.queryKey.includes(groupeId) ? precedente : undefined,
    staleTime: RELECTURE_GALERIE_MS,
    refetchInterval: RELECTURE_GALERIE_MS,
  });
}

/** Photo retenue par `trierSelection`, avec le nom à montrer en cas de refus. */
export interface PhotoAEnvoyer {
  uri: string;
  nom: string;
}

/** Bilan d'un envoi : photos ajoutées et photos refusées, chacune avec sa raison. */
export interface BilanEnvoi {
  ajoutees: number;
  refus: Refus[];
}

const messageDe = (err: unknown) =>
  err instanceof ErreurClientApi || err instanceof Error
    ? err.message
    : 'Une erreur est survenue. Réessaie.';

/**
 * Réduit la photo (T07.10) et lit la photo et sa miniature, prêtes à l'envoi. Lève une erreur
 * avec le motif à montrer : photo illisible, ou trop lourde même réduite.
 */
async function lirePhotoReduite(uri: string): Promise<{ contenu: Blob; miniature: Blob }> {
  let contenu: Blob;
  let miniature: Blob;
  try {
    const reduite = await reduirePhoto(uri);
    contenu = await lireFichier(reduite.photo);
    miniature = await lireFichier(reduite.miniature);
  } catch {
    throw new Error('photo illisible.');
  }
  // Garde-fou : une photo réduite ne devrait jamais approcher les limites de l'API.
  if (contenu.size > PHOTO_TAILLE_MAX || miniature.size > MINIATURE_TAILLE_MAX) {
    throw new Error(MESSAGE_TAILLE);
  }
  return { contenu, miniature };
}

/**
 * Télécharge les photos sélectionnées (T07.5) puis ouvre la feuille de partage ; `progression`
 * (de 0 à 1) n'est définie que pendant le téléchargement.
 */
export function useTelechargerPhotos(groupeId: string) {
  const { client } = useSession();
  const [progression, setProgression] = useState<number>();
  const mutation = useMutation({
    mutationFn: async (photoIds: readonly string[]) => {
      setProgression(0);
      try {
        const requete = await client.preparerTelechargementPhotos(groupeId, photoIds);
        await telechargerEtPartager(requete, setProgression);
      } finally {
        setProgression(undefined);
      }
    },
  });
  return { ...mutation, progression };
}

/**
 * Suppression des photos sélectionnées (T07.6) : la galerie est relue, et la conversation, dont
 * les messages perdent la photo supprimée.
 */
export function useSupprimerPhotos(groupeId: string) {
  const { client: api } = useSession();
  const client = useQueryClient();
  return useMutation({
    mutationFn: (ids: readonly string[]) => api.supprimerPhotos(groupeId, { ids: [...ids] }),
    onSuccess: () =>
      Promise.all([
        client.invalidateQueries({ queryKey: cles.groupes.galerie(groupeId) }),
        client.invalidateQueries({ queryKey: cles.groupes.messages(groupeId) }),
      ]),
  });
}

/**
 * Aime une photo ou retire son « j'aime » (T07.8). Les favoris changent aussitôt, dans tous les tris
 * en cache ; un échec remet la photo dans le dernier état confirmé par le serveur. Les appuis rapprochés partent l'un après
 * l'autre (`scope`), et la galerie n'est relue qu'après le dernier.
 */
export function useAimerPhoto(groupeId: string) {
  const { client: api } = useSession();
  const client = useQueryClient();
  const cle = cles.groupes.galerie(groupeId);
  const mutationKey = [...cle, 'aimer'];
  /** Dernier état confirmé par le serveur des photos touchées. */
  const confirmees = useRef(new Map<string, boolean>());
  /** Vrai si aucun autre appui sur cette photo n'attend : c'est lui qui donne l'état final. */
  const seulAppui = (photoId: string) =>
    client.isMutating({
      mutationKey,
      predicate: (m) =>
        (m.state.variables as { photo: PhotoGalerie } | undefined)?.photo.id === photoId,
    }) === 1;
  const ranger = (photo: PhotoGalerie, aimee: boolean) => {
    client.setQueriesData<Galerie>({ queryKey: cle }, (galerie) => {
      if (!galerie) return galerie;
      const autres = galerie.aimees.filter((p) => p.id !== photo.id);
      return { ...galerie, aimees: aimee ? [photo, ...autres] : autres };
    });
  };
  return useMutation({
    mutationKey,
    scope: { id: mutationKey.join('/') },
    mutationFn: ({ photo, aimee }: { photo: PhotoGalerie; aimee: boolean }) =>
      api.aimerPhoto(groupeId, photo.id, aimee),
    onMutate: async ({ photo, aimee }) => {
      if (seulAppui(photo.id)) confirmees.current.set(photo.id, !aimee);
      // Une relecture déjà partie ramènerait l'ancien état.
      await client.cancelQueries({ queryKey: cle });
      ranger(photo, aimee);
    },
    onSuccess: (_reponse, { photo, aimee }) => {
      confirmees.current.set(photo.id, aimee);
    },
    onError: (_err, { photo }) => {
      if (seulAppui(photo.id)) ranger(photo, confirmees.current.get(photo.id) ?? false);
    },
    onSettled: () => {
      if (client.isMutating({ mutationKey }) === 1) {
        void client.invalidateQueries({ queryKey: cle });
      }
    },
  });
}

/**
 * Ajout de photos à la galerie (T07.1) : réduction en JPEG avec une miniature (T07.10), une URL
 * d'envoi par fichier, dépôt direct sur le stockage, puis validation par l'API. Une photo refusée
 * n'arrête pas les autres.
 */
export function useAjouterPhotos(groupeId: string) {
  const { client: api } = useSession();
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (photos: PhotoAEnvoyer[]): Promise<BilanEnvoi> => {
      const refus: Refus[] = [];
      const fichiers: { nom: string; contenu: Blob; miniature: Blob }[] = [];
      for (const photo of photos) {
        try {
          fichiers.push({ nom: photo.nom, ...(await lirePhotoReduite(photo.uri)) });
        } catch (err) {
          refus.push({ nom: photo.nom, message: messageDe(err) });
        }
      }
      if (fichiers.length === 0) return { ajoutees: 0, refus };
      let envois: EnvoiPhotoGalerie[];
      try {
        ({ envois } = await api.preparerEnvoisGalerie(groupeId, {
          photos: fichiers.map((f) => ({
            type: 'image/jpeg',
            taille: f.contenu.size,
            tailleMiniature: f.miniature.size,
          })),
        }));
      } catch (err) {
        // Aucune URL d'envoi : chaque photo restante est refusée avec la raison donnée par l'API.
        const message = messageDe(err);
        return {
          ajoutees: 0,
          refus: [...refus, ...fichiers.map((f) => ({ nom: f.nom, message }))],
        };
      }
      let ajoutees = 0;
      for (const [i, fichier] of fichiers.entries()) {
        const envoi = envois[i];
        if (!envoi) {
          refus.push({ nom: fichier.nom, message: 'envoi non préparé. Réessaie.' });
          continue;
        }
        try {
          await api.deposerPhoto(envoi.url, 'image/jpeg', fichier.contenu);
          await api.deposerPhoto(envoi.miniature.url, 'image/jpeg', fichier.miniature);
          await api.ajouterPhotoGalerie(groupeId, {
            cle: envoi.cle,
            cleMiniature: envoi.miniature.cle,
          });
          ajoutees += 1;
        } catch (err) {
          refus.push({ nom: fichier.nom, message: messageDe(err) });
        }
      }
      return { ajoutees, refus };
    },
    onSettled: () => client.invalidateQueries({ queryKey: cles.groupes.galerie(groupeId) }),
  });
}

/**
 * Photo de la messagerie (T03.5) : réduite, déposée sur le stockage puis ajoutée à la galerie du
 * groupe, comme dans la galerie ; rend son identifiant, à joindre au message. Une erreur porte le
 * motif à montrer.
 */
export function useAjouterPhotoMessage(groupeId: string) {
  const { client: api } = useSession();
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (uri: string): Promise<string> => {
      const { contenu, miniature } = await lirePhotoReduite(uri);
      const {
        envois: [envoi],
      } = await api.preparerEnvoisGalerie(groupeId, {
        photos: [{ type: 'image/jpeg', taille: contenu.size, tailleMiniature: miniature.size }],
      });
      if (!envoi) throw new Error('envoi non préparé.');
      await api.deposerPhoto(envoi.url, 'image/jpeg', contenu);
      await api.deposerPhoto(envoi.miniature.url, 'image/jpeg', miniature);
      const photo = await api.ajouterPhotoGalerie(groupeId, {
        cle: envoi.cle,
        cleMiniature: envoi.miniature.cle,
      });
      return photo.id;
    },
    onSettled: () => client.invalidateQueries({ queryKey: cles.groupes.galerie(groupeId) }),
  });
}
