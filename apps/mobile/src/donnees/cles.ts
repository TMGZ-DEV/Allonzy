import type { Position } from '@allonzy/shared';

/**
 * Clés de requête de l'app, rangées par ressource : invalider un préfixe (ex. `cles.groupes.tous`)
 * rafraîchit toutes les requêtes qui en dépendent. Toute nouvelle requête ajoute sa clé ici.
 */
export const cles = {
  /** Utilisateur connecté (`GET /auth/moi`). */
  moi: ['moi'] as const,
  /** Liste personnelle de l'utilisateur connecté (T06.4), la même depuis chaque groupe. */
  listePersonnelle: ['listePersonnelle'] as const,
  /** Lieux cherchés et adresses de points (US21) : hors des groupes, jamais relus par le temps réel. */
  lieux: {
    recherche: (idGroupe: string, texte: string) => ['lieux', idGroupe, texte] as const,
    cadrage: (idGroupe: string, textes: readonly string[]) =>
      ['lieux', idGroupe, 'cadrage', ...textes] as const,
    adresse: (idGroupe: string, position: Position | null) =>
      ['lieux', idGroupe, 'adresse', position?.latitude, position?.longitude] as const,
  },
  groupes: {
    tous: ['groupes'] as const,
    /** « Mes groupes » : à invalider après la création, l'arrivée ou le départ d'un groupe. */
    liste: () => [...cles.groupes.tous, 'liste'] as const,
    detail: (idGroupe: string) => [...cles.groupes.tous, idGroupe] as const,
    /** Sous le détail : relue avec lui (ajout d'un membre, temps réel). */
    membres: (idGroupe: string) => [...cles.groupes.detail(idGroupe), 'membres'] as const,
    /** Sous le détail : relue après la création, la modification ou la suppression d'une dépense. */
    depenses: (idGroupe: string) => [...cles.groupes.detail(idGroupe), 'depenses'] as const,
    /** Sous la liste des dépenses : relus avec elle (changement de dépense, remboursement effectué). */
    soldes: (idGroupe: string) => [...cles.groupes.depenses(idGroupe), 'soldes'] as const,
    /** Sous la liste des dépenses, comme les soldes dont ils découlent. */
    remboursements: (idGroupe: string) =>
      [...cles.groupes.depenses(idGroupe), 'remboursements'] as const,
    /** Sous le détail : complétée par l'envoi et par le temps réel, relue à la resynchronisation. */
    messages: (idGroupe: string) => [...cles.groupes.detail(idGroupe), 'messages'] as const,
    /** Sous le détail : relue après la création d'une proposition d'activité. */
    propositions: (idGroupe: string) => [...cles.groupes.detail(idGroupe), 'propositions'] as const,
    /** Sous le détail : calendrier commun (T08.1), relu après l'ajout, la modification ou le retrait d'une activité. */
    activites: (idGroupe: string) => [...cles.groupes.detail(idGroupe), 'activites'] as const,
    /** Sous le détail : carte des activités (T10.1), relue à chaque ouverture de l'écran. */
    carte: (idGroupe: string) => [...cles.groupes.detail(idGroupe), 'carte'] as const,
    /** Sous le détail : trajets entre activités du calendrier (T10.2). */
    trajets: (idGroupe: string) => [...cles.groupes.detail(idGroupe), 'trajets'] as const,
    /** Sous le détail : disponibilités des membres (T09.1), relues après un ajout ou un retrait. */
    disponibilites: (idGroupe: string) =>
      [...cles.groupes.detail(idGroupe), 'disponibilites'] as const,
    /** Sous le détail : liste commune du groupe (T06.3). */
    listeCommune: (idGroupe: string) => [...cles.groupes.detail(idGroupe), 'listeCommune'] as const,
    /** Sous le détail : galerie photo du groupe (T07.1), relue après un ajout. */
    galerie: (idGroupe: string) => [...cles.groupes.detail(idGroupe), 'galerie'] as const,
    /** Sous le détail : résumé de l'accueil (mot, non lus, nouvelles photos). */
    accueil: (idGroupe: string) => [...cles.groupes.detail(idGroupe), 'accueil'] as const,
    /** Sous le détail : réglage « couper les notifications de ce groupe » (T11.0). */
    notifications: (idGroupe: string) =>
      [...cles.groupes.detail(idGroupe), 'notifications'] as const,
    /** Sous la liste des dépenses : relue avec elle. */
    depense: (idGroupe: string, idDepense: string) =>
      [...cles.groupes.depenses(idGroupe), idDepense] as const,
  },
};
