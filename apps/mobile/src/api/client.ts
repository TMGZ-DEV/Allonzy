import { CODE_MISE_A_JOUR_REQUISE, ENTETE_VERSION_APP } from '@allonzy/shared';
import type {
  AccueilGroupe,
  MotGroupe,
  VuGroupe,
  CarteGroupe,
  TrajetsGroupe,
  Activite,
  AjoutDisponibilite,
  CreationActivite,
  Disponibilite,
  ListeCreneaux,
  ListeDisponibilites,
  ListeActivites,
  CreationDepense,
  CreationProposition,
  Depense,
  EnvoiMessage,
  ListeDepenses,
  ListeCommune,
  ListePersonnelle,
  ReglageNotifications,
  ElementPersonnel,
  Galerie,
  DemandeEnvoisGalerie,
  EnvoisGalerie,
  AjoutPhotoGalerie,
  PhotoGalerie,
  ListeMessages,
  AdressePoint,
  ListeLieux,
  Position,
  ListePropositions,
  Message,
  Proposition,
  VoteSondage,
  ListeRemboursements,
  ListeSoldes,
  ModificationActivite,
  ModificationDepense,
  NouveauRemboursement,
  RemboursementEffectue,
  AdhesionInvitation,
  AjoutElement,
  CocheElement,
  AjoutMembre,
  ElementListe,
  Connexion,
  ConnexionApple,
  Deconnexion,
  EnregistrementAppareil,
  ConnexionGoogle,
  CreationGroupe,
  CreationProfil,
  ExportDonnees,
  Groupe,
  Inscription,
  Invitation,
  JetonsSession,
  MembreAjoute,
  MembreGroupe,
  ModificationCentresInteret,
  ModificationProfil,
  MotDePasseOublie,
  PhotosSupprimees,
  Profil,
  SuppressionCompte,
  SuppressionPhotos,
  TriGalerie,
  TransfertAdmin,
  UtilisateurConnecte,
} from '@allonzy/shared';

/** Stockage du jeton de rafraîchissement (expo-secure-store en vrai, mémoire dans les tests). */
export interface StockageJeton {
  lire(): Promise<string | null>;
  ecrire(jeton: string): Promise<void>;
  effacer(): Promise<void>;
}

/** Erreur renvoyée par l'API (format `{ erreur: { code, message } }`) ou réseau injoignable. */
export class ErreurClientApi extends Error {
  constructor(
    readonly statut: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

type Fetch = typeof fetch;

/** Issue d'un renouvellement : réussi, refusé par le serveur (session finie) ou réseau injoignable. */
type Renouvellement = 'ok' | 'refuse' | 'reseau';

interface OptionsRequete {
  methode?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  corps?: unknown;
  /** Ajoute le jeton d'accès et le renouvelle une fois si l'API répond 401. */
  authentifie?: boolean;
}

/**
 * Seul point d'appel à l'API du mobile. Le jeton d'accès reste en mémoire ;
 * le jeton de rafraîchissement est dans le stockage sécurisé.
 */
export class ClientApi {
  private jetonAcces: string | null = null;
  private renouvellementEnCours: Promise<Renouvellement> | null = null;
  private surSessionPerdue: () => void = () => undefined;
  private surMiseAJourRequise: () => void = () => undefined;
  /** Change à chaque déconnexion : un renouvellement commencé avant ne rouvre pas la session. */
  private generation = 0;
  /** Jeton push du téléphone (T11.0), envoyé à la déconnexion pour qu'il soit retiré du compte. */
  private jetonAppareil: string | null = null;

  constructor(
    private readonly urlBase: string,
    private readonly stockage: StockageJeton,
    private readonly fetchFn: Fetch = (...args) => fetch(...args),
    /** Version de l'app, envoyée à chaque requête (mise à jour obligatoire, T16.3). */
    private readonly versionApp?: string,
  ) {}

  /** Enregistre la fonction appelée quand l'API exige une version plus récente de l'app. */
  quandMiseAJourRequise(rappel: () => void): void {
    this.surMiseAJourRequise = rappel;
  }

  /** Enregistre la fonction appelée quand la session est perdue (renouvellement refusé). */
  quandSessionPerdue(rappel: () => void): void {
    this.surSessionPerdue = rappel;
  }

  /**
   * Au démarrage : rouvre la session si un jeton de rafraîchissement est stocké.
   * Hors ligne, la session est gardée : le jeton sera renouvelé à la première requête.
   */
  async restaurer(): Promise<boolean> {
    if (!(await this.stockage.lire())) return false;
    return (await this.renouveler()) !== 'refuse';
  }

  /** Crée le compte puis s'y connecte (l'API ne dit pas si l'e-mail était déjà pris). */
  async inscrire(identifiants: Inscription): Promise<void> {
    await this.requete('/auth/inscription', { methode: 'POST', corps: identifiants });
    await this.connecter(identifiants);
  }

  /** Demande un lien de nouveau mot de passe ; l'API ne dit pas si le compte existe. */
  async demanderReinitialisation(demande: MotDePasseOublie): Promise<void> {
    await this.requete('/auth/mot-de-passe-oublie', { methode: 'POST', corps: demande });
  }

  async connecter(identifiants: Connexion): Promise<void> {
    const jetons = await this.requete<JetonsSession>('/auth/connexion', {
      methode: 'POST',
      corps: identifiants,
    });
    await this.enregistrer(jetons);
  }

  /** Ouvre la session avec le jeton d'identité rendu par Google (compte créé au premier passage). */
  async connecterGoogle(jetonIdentite: string): Promise<void> {
    const corps: ConnexionGoogle = { jetonIdentite };
    const jetons = await this.requete<JetonsSession>('/auth/google', { methode: 'POST', corps });
    await this.enregistrer(jetons);
  }

  /**
   * Ouvre la session avec le jeton d'identité rendu par Apple ; `prenom` n'est donné par Apple
   * qu'à la première autorisation (gardé par l'API à la création du compte).
   */
  async connecterApple(jetonIdentite: string, prenom: string | null): Promise<void> {
    const corps: ConnexionApple = { jetonIdentite, prenom };
    const jetons = await this.requete<JetonsSession>('/auth/apple', { methode: 'POST', corps });
    await this.enregistrer(jetons);
  }

  /** Révoque la session côté serveur ; les jetons locaux sont effacés même hors ligne. */
  async deconnecter(): Promise<void> {
    const jeton = await this.stockage.lire();
    const jetonAppareil = this.jetonAppareil ?? undefined;
    this.generation += 1;
    this.jetonAcces = null;
    this.jetonAppareil = null;
    await this.stockage.effacer();
    if (!jeton) return;
    try {
      const corps: Deconnexion = { jetonRafraichissement: jeton, jetonAppareil };
      await this.requete('/auth/deconnexion', { methode: 'POST', corps });
    } catch {
      // shortcut: hors ligne, le jeton expirera seul côté serveur (30 jours).
    }
  }

  /**
   * Supprime le compte (T01.2) puis efface les jetons locaux : le serveur a déjà fermé
   * toutes les sessions, pas besoin d'appeler la déconnexion.
   */
  async supprimerCompte(corps?: SuppressionCompte): Promise<void> {
    await this.requete<undefined>('/profil', { methode: 'DELETE', corps, authentifie: true });
    this.generation += 1;
    this.jetonAcces = null;
    await this.stockage.effacer();
  }

  /** Export de toutes mes données (T15.7). */
  exporterDonnees(): Promise<ExportDonnees> {
    return this.requete<ExportDonnees>('/profil/export', { authentifie: true });
  }

  moi(): Promise<UtilisateurConnecte> {
    return this.requete<UtilisateurConnecte>('/auth/moi', { authentifie: true });
  }

  /** Accepte la version lue des conditions d'utilisation (T15.8) ; 409 si elle n'est plus en vigueur. */
  async accepterConditions(version: number): Promise<void> {
    await this.requete<undefined>('/profil/conditions', {
      methode: 'POST',
      corps: { version },
      authentifie: true,
    });
  }

  /** Remplace le pseudo provisoire de l'inscription par le profil choisi (une seule fois). */
  creerProfil(profil: CreationProfil): Promise<Profil> {
    return this.requete<Profil>('/profil', { methode: 'POST', corps: profil, authentifie: true });
  }

  /** Remplace le profil déjà créé (mêmes règles qu'à la création). */
  modifierProfil(profil: ModificationProfil): Promise<Profil> {
    return this.requete<Profil>('/profil', { methode: 'PUT', corps: profil, authentifie: true });
  }

  /** Remplace les centres d'intérêts (T01.3) ; rend le profil à jour. */
  modifierCentresInteret(corps: ModificationCentresInteret): Promise<Profil> {
    return this.requete<Profil>('/profil/centres-interet', {
      methode: 'PUT',
      corps,
      authentifie: true,
    });
  }

  /** Groupes dont l'utilisateur connecté est membre actif, par date de début. */
  mesGroupes(): Promise<Groupe[]> {
    return this.requete<Groupe[]>('/groupes', { authentifie: true });
  }

  /** Crée un groupe dont l'utilisateur connecté devient l'administrateur. */
  creerGroupe(groupe: CreationGroupe): Promise<Groupe> {
    return this.requete<Groupe>('/groupes', { methode: 'POST', corps: groupe, authentifie: true });
  }

  /** Crée un nouveau lien d'invitation (7 jours) ; l'ancien ne vaut plus. Réservé à l'admin. */
  genererInvitation(groupeId: string): Promise<Invitation> {
    return this.requete<Invitation>(`/groupes/${encodeURIComponent(groupeId)}/invitation`, {
      methode: 'POST',
      authentifie: true,
    });
  }

  /** Membres actifs du groupe, l'administrateur en tête. Réservé aux membres. */
  membres(groupeId: string): Promise<MembreGroupe[]> {
    return this.requete<MembreGroupe[]>(`/groupes/${encodeURIComponent(groupeId)}/membres`, {
      authentifie: true,
    });
  }

  /** Dépenses du groupe (la plus récente d'abord) et sa devise. Réservé aux membres. */
  depenses(groupeId: string): Promise<ListeDepenses> {
    return this.requete<ListeDepenses>(`/groupes/${encodeURIComponent(groupeId)}/depenses`, {
      authentifie: true,
    });
  }

  /** Une dépense du groupe : payeur, participants et part de chacun. Réservé aux membres. */
  depense(groupeId: string, depenseId: string): Promise<Depense> {
    return this.requete<Depense>(
      `/groupes/${encodeURIComponent(groupeId)}/depenses/${encodeURIComponent(depenseId)}`,
      { authentifie: true },
    );
  }

  /** Solde de chaque membre, actuel ou parti, dans l'ordre d'arrivée. Réservé aux membres. */
  soldes(groupeId: string): Promise<ListeSoldes> {
    return this.requete<ListeSoldes>(`/groupes/${encodeURIComponent(groupeId)}/soldes`, {
      authentifie: true,
    });
  }

  /** Virements qui soldent les comptes du groupe : qui doit combien à qui. Réservé aux membres. */
  remboursements(groupeId: string): Promise<ListeRemboursements> {
    return this.requete<ListeRemboursements>(
      `/groupes/${encodeURIComponent(groupeId)}/remboursements`,
      { authentifie: true },
    );
  }

  /** Marque un remboursement effectué (T04.7) : réservé à celui qui rembourse ou qui reçoit. */
  rembourser(
    groupeId: string,
    remboursement: NouveauRemboursement,
  ): Promise<RemboursementEffectue> {
    return this.requete<RemboursementEffectue>(
      `/groupes/${encodeURIComponent(groupeId)}/remboursements`,
      { methode: 'POST', corps: remboursement, authentifie: true },
    );
  }

  /**
   * Une page de messages du groupe, du plus ancien au plus récent : les derniers, ou ceux qui
   * précèdent le message `avant`. Réservé aux membres.
   */
  messages(groupeId: string, avant?: string): Promise<ListeMessages> {
    const requete = avant ? `?avant=${encodeURIComponent(avant)}` : '';
    return this.requete<ListeMessages>(
      `/groupes/${encodeURIComponent(groupeId)}/messages${requete}`,
      { authentifie: true },
    );
  }

  /** Envoie un message au groupe ; l'API le diffuse aux membres connectés. Réservé aux membres. */
  envoyerMessage(groupeId: string, message: EnvoiMessage): Promise<Message> {
    return this.requete<Message>(`/groupes/${encodeURIComponent(groupeId)}/messages`, {
      methode: 'POST',
      corps: message,
      authentifie: true,
    });
  }

  /** Vote (ou change son vote) à un sondage du groupe (T03.4) ; rend le sondage à jour. */
  voterSondage(groupeId: string, messageId: string, vote: VoteSondage): Promise<Message> {
    return this.requete<Message>(
      `/groupes/${encodeURIComponent(groupeId)}/messages/${encodeURIComponent(messageId)}/vote`,
      { methode: 'PUT', corps: vote, authentifie: true },
    );
  }

  /** Liste commune du groupe, la même pour tous ses membres (T06.3). Réservé aux membres. */
  listeCommune(groupeId: string): Promise<ListeCommune> {
    return this.requete<ListeCommune>(`/groupes/${encodeURIComponent(groupeId)}/liste`, {
      authentifie: true,
    });
  }

  /** Photos de la galerie du groupe, dans l'ordre demandé (T07.7). Réservé aux membres. */
  galerie(groupeId: string, { tri, ordre }: TriGalerie): Promise<Galerie> {
    const requete = new URLSearchParams({ tri, ordre }).toString();
    return this.requete<Galerie>(`/groupes/${encodeURIComponent(groupeId)}/photos?${requete}`, {
      authentifie: true,
    });
  }

  /** URL d'envoi présignées, une par photo annoncée (10 au plus, T07.1). */
  preparerEnvoisGalerie(groupeId: string, demande: DemandeEnvoisGalerie): Promise<EnvoisGalerie> {
    return this.requete<EnvoisGalerie>(`/groupes/${encodeURIComponent(groupeId)}/photos/envois`, {
      methode: 'POST',
      corps: demande,
      authentifie: true,
    });
  }

  /**
   * Dépose le fichier sur l'URL présignée (stockage, pas l'API) : ni jeton, ni en-tête de version.
   * Le type et la taille doivent être ceux annoncés à `preparerEnvoisGalerie`.
   */
  async deposerPhoto(url: string, type: string, fichier: Blob): Promise<void> {
    let reponse: Response;
    try {
      reponse = await this.fetchFn(url, {
        method: 'PUT',
        headers: { 'Content-Type': type },
        body: fichier,
      });
    } catch {
      throw erreurReseau();
    }
    if (!reponse.ok) {
      throw new ErreurClientApi(reponse.status, 'ENVOI_ECHOUE', 'L’envoi de la photo a échoué.');
    }
  }

  /**
   * Adresse et en-têtes du téléchargement des photos sélectionnées (T07.5), pour le téléchargement
   * natif du fichier (pas du JSON). Le jeton d'accès est renouvelé juste avant : il reste valable
   * au début du téléchargement, seul moment où l'API le vérifie.
   */
  async preparerTelechargementPhotos(
    groupeId: string,
    photoIds: readonly string[],
  ): Promise<{ url: string; entetes: Record<string, string> }> {
    const jeton = await this.jetonTempsReel(true);
    if (!jeton) throw erreurReseau();
    const entetes: Record<string, string> = { Authorization: `Bearer ${jeton}` };
    if (this.versionApp) entetes[ENTETE_VERSION_APP] = this.versionApp;
    const ids = encodeURIComponent(photoIds.join(','));
    return {
      url: `${this.urlBase}/groupes/${encodeURIComponent(groupeId)}/photos/telechargement?ids=${ids}`,
      entetes,
    };
  }

  /** Valide une photo déposée et l'ajoute à la galerie du groupe (T07.1). */
  ajouterPhotoGalerie(groupeId: string, ajout: AjoutPhotoGalerie): Promise<PhotoGalerie> {
    return this.requete<PhotoGalerie>(`/groupes/${encodeURIComponent(groupeId)}/photos`, {
      methode: 'POST',
      corps: ajout,
      authentifie: true,
    });
  }

  /**
   * Supprime des photos de la galerie (T07.6) : toutes ou aucune. Chacune doit être du demandeur,
   * sauf pour l'administrateur du groupe ; le serveur le revérifie.
   */
  supprimerPhotos(groupeId: string, suppression: SuppressionPhotos): Promise<PhotosSupprimees> {
    return this.requete<PhotosSupprimees>(
      `/groupes/${encodeURIComponent(groupeId)}/photos/suppression`,
      { methode: 'POST', corps: suppression, authentifie: true },
    );
  }

  /** Aime une photo ou retire son « j'aime » (T07.8) : personnel, répétable sans erreur. */
  aimerPhoto(groupeId: string, photoId: string, aimee: boolean): Promise<void> {
    return this.requete<undefined>(
      `/groupes/${encodeURIComponent(groupeId)}/photos/${encodeURIComponent(photoId)}/aime`,
      { methode: aimee ? 'PUT' : 'DELETE', authentifie: true },
    );
  }

  /** Retire un élément de la liste commune du groupe (T06.2). Réservé aux membres. */
  retirerElement(groupeId: string, elementId: string): Promise<void> {
    return this.requete<undefined>(
      `/groupes/${encodeURIComponent(groupeId)}/liste/elements/${encodeURIComponent(elementId)}`,
      { methode: 'DELETE', authentifie: true },
    );
  }

  /** Coche ou décoche un élément de la liste commune du groupe (T06.5). Réservé aux membres. */
  cocherElement(groupeId: string, elementId: string, coche: CocheElement): Promise<ElementListe> {
    return this.requete<ElementListe>(
      `/groupes/${encodeURIComponent(groupeId)}/liste/elements/${encodeURIComponent(elementId)}`,
      { methode: 'PATCH', corps: coche, authentifie: true },
    );
  }

  /** Ajoute un élément à la liste commune du groupe (T06.1). Réservé aux membres. */
  ajouterElement(groupeId: string, element: AjoutElement): Promise<ElementListe> {
    return this.requete<ElementListe>(`/groupes/${encodeURIComponent(groupeId)}/liste/elements`, {
      methode: 'POST',
      corps: element,
      authentifie: true,
    });
  }

  /** Relie ce téléphone au compte connecté pour recevoir ses notifications (T11.0). */
  async enregistrerAppareil(jeton: string): Promise<void> {
    // Retenu avant l'envoi : même si l'enregistrement échoue (hors ligne), la déconnexion
    // demandera le retrait d'un éventuel enregistrement précédent de ce téléphone.
    this.jetonAppareil = jeton;
    const corps: EnregistrementAppareil = { jeton };
    await this.requete<undefined>('/notifications/appareil', {
      methode: 'PUT',
      corps,
      authentifie: true,
    });
  }

  /** Résumé de l'accueil du groupe, propre au membre connecté : mot, non lus, photos. */
  accueil(groupeId: string): Promise<AccueilGroupe> {
    return this.requete<AccueilGroupe>(`/groupes/${encodeURIComponent(groupeId)}/accueil`, {
      authentifie: true,
    });
  }

  /** Les messages ou les photos du groupe viennent d'être regardés. */
  marquerVu(groupeId: string, vu: VuGroupe): Promise<void> {
    return this.requete(`/groupes/${encodeURIComponent(groupeId)}/vu`, {
      methode: 'PUT',
      corps: vu,
      authentifie: true,
    });
  }

  /** Change le mot manuscrit du groupe ; vide, le mot par défaut revient. */
  changerMot(groupeId: string, mot: MotGroupe): Promise<AccueilGroupe> {
    return this.requete<AccueilGroupe>(`/groupes/${encodeURIComponent(groupeId)}/mot`, {
      methode: 'PUT',
      corps: mot,
      authentifie: true,
    });
  }

  /** Réglage « couper les notifications de ce groupe » du membre connecté (T11.0). */
  reglageNotifications(groupeId: string): Promise<ReglageNotifications> {
    return this.requete<ReglageNotifications>(
      `/groupes/${encodeURIComponent(groupeId)}/notifications`,
      { authentifie: true },
    );
  }

  reglerNotifications(
    groupeId: string,
    reglage: ReglageNotifications,
  ): Promise<ReglageNotifications> {
    return this.requete<ReglageNotifications>(
      `/groupes/${encodeURIComponent(groupeId)}/notifications`,
      { methode: 'PUT', corps: reglage, authentifie: true },
    );
  }

  /** Liste personnelle de l'utilisateur connecté (T06.4), visible par lui seul. */
  listePersonnelle(): Promise<ListePersonnelle> {
    return this.requete<ListePersonnelle>('/liste-personnelle', { authentifie: true });
  }

  /** Ajoute un élément à sa liste personnelle (T06.4). */
  ajouterElementPersonnel(element: AjoutElement): Promise<ElementPersonnel> {
    return this.requete<ElementPersonnel>('/liste-personnelle/elements', {
      methode: 'POST',
      corps: element,
      authentifie: true,
    });
  }

  /** Retire un élément de sa liste personnelle (T06.4). */
  retirerElementPersonnel(elementId: string): Promise<void> {
    return this.requete<undefined>(`/liste-personnelle/elements/${encodeURIComponent(elementId)}`, {
      methode: 'DELETE',
      authentifie: true,
    });
  }

  /** Coche ou décoche un élément de sa liste personnelle (T06.4). */
  cocherElementPersonnel(elementId: string, coche: CocheElement): Promise<ElementPersonnel> {
    return this.requete<ElementPersonnel>(
      `/liste-personnelle/elements/${encodeURIComponent(elementId)}`,
      { methode: 'PATCH', corps: coche, authentifie: true },
    );
  }

  /** Carte des activités et propositions du groupe (T10.1). Réservé aux membres. */
  carte(groupeId: string): Promise<CarteGroupe> {
    return this.requete<CarteGroupe>(`/groupes/${encodeURIComponent(groupeId)}/carte`, {
      authentifie: true,
    });
  }

  /** Trajets entre activités consécutives du calendrier (T10.2). Réservé aux membres. */
  trajets(groupeId: string): Promise<TrajetsGroupe> {
    return this.requete<TrajetsGroupe>(`/groupes/${encodeURIComponent(groupeId)}/trajets`, {
      authentifie: true,
    });
  }

  /** Lieux du pays du groupe qui correspondent à la recherche (US21). Réservé aux membres. */
  chercherLieux(groupeId: string, recherche: string): Promise<ListeLieux> {
    return this.requete<ListeLieux>(
      `/groupes/${encodeURIComponent(groupeId)}/lieux?recherche=${encodeURIComponent(recherche)}`,
      { authentifie: true },
    );
  }

  /** Adresse d'un point de la carte (US21). Réservé aux membres. */
  adresse(groupeId: string, { latitude, longitude }: Position): Promise<AdressePoint> {
    // toFixed : jamais de notation « 1e-7 », que l'API refuse.
    return this.requete<AdressePoint>(
      `/groupes/${encodeURIComponent(groupeId)}/lieux/adresse?latitude=${latitude.toFixed(6)}&longitude=${longitude.toFixed(6)}`,
      { authentifie: true },
    );
  }

  /** Activités du calendrier commun, dans l'ordre chronologique. Réservé aux membres. */
  activites(groupeId: string): Promise<ListeActivites> {
    return this.requete<ListeActivites>(`/groupes/${encodeURIComponent(groupeId)}/activites`, {
      authentifie: true,
    });
  }

  /** Ajoute une activité au calendrier commun du groupe (T08.1). Réservé aux membres. */
  creerActivite(groupeId: string, activite: CreationActivite): Promise<Activite> {
    return this.requete<Activite>(`/groupes/${encodeURIComponent(groupeId)}/activites`, {
      methode: 'POST',
      corps: activite,
      authentifie: true,
    });
  }

  /** Modifie une activité du calendrier (T08.3). Réservé à son auteur et à l'administrateur du groupe. */
  modifierActivite(
    groupeId: string,
    activiteId: string,
    activite: ModificationActivite,
  ): Promise<Activite> {
    return this.requete<Activite>(
      `/groupes/${encodeURIComponent(groupeId)}/activites/${encodeURIComponent(activiteId)}`,
      { methode: 'PUT', corps: activite, authentifie: true },
    );
  }

  /** Retire une activité du calendrier (T08.2). Réservé à son auteur et à l'administrateur du groupe. */
  supprimerActivite(groupeId: string, activiteId: string): Promise<void> {
    return this.requete<undefined>(
      `/groupes/${encodeURIComponent(groupeId)}/activites/${encodeURIComponent(activiteId)}`,
      { methode: 'DELETE', authentifie: true },
    );
  }

  /** Disponibilités des membres actifs du groupe, dans l'ordre chronologique (T09.1). Réservé aux membres. */
  disponibilites(groupeId: string): Promise<ListeDisponibilites> {
    return this.requete<ListeDisponibilites>(
      `/groupes/${encodeURIComponent(groupeId)}/disponibilites`,
      { authentifie: true },
    );
  }

  /** Meilleurs créneaux à venir d'au moins `dureeMin` jours, les mieux classés d'abord (T09.3). Réservé aux membres. */
  creneaux(groupeId: string, dureeMin: number): Promise<ListeCreneaux> {
    return this.requete<ListeCreneaux>(
      `/groupes/${encodeURIComponent(groupeId)}/disponibilites/creneaux?dureeMin=${String(dureeMin)}`,
      { authentifie: true },
    );
  }

  /** Ajoute un jour ou une plage de jours de disponibilité du membre connecté (T09.1). */
  ajouterDisponibilite(
    groupeId: string,
    disponibilite: AjoutDisponibilite,
  ): Promise<Disponibilite> {
    return this.requete<Disponibilite>(`/groupes/${encodeURIComponent(groupeId)}/disponibilites`, {
      methode: 'POST',
      corps: disponibilite,
      authentifie: true,
    });
  }

  /** Retire une disponibilité du membre connecté (T09.2). Réservé à son auteur. */
  retirerDisponibilite(groupeId: string, disponibiliteId: string): Promise<void> {
    return this.requete<undefined>(
      `/groupes/${encodeURIComponent(groupeId)}/disponibilites/${encodeURIComponent(disponibiliteId)}`,
      { methode: 'DELETE', authentifie: true },
    );
  }

  /** Propositions d'activité du groupe, la plus récente d'abord. Réservé aux membres. */
  propositions(groupeId: string): Promise<ListePropositions> {
    return this.requete<ListePropositions>(
      `/groupes/${encodeURIComponent(groupeId)}/propositions`,
      { authentifie: true },
    );
  }

  /** Enregistre une proposition d'activité dans le groupe. Réservé aux membres. */
  creerProposition(groupeId: string, proposition: CreationProposition): Promise<Proposition> {
    return this.requete<Proposition>(`/groupes/${encodeURIComponent(groupeId)}/propositions`, {
      methode: 'POST',
      corps: proposition,
      authentifie: true,
    });
  }

  /** Retire un message de l'utilisateur (T03.3). */
  supprimerMessage(groupeId: string, messageId: string): Promise<void> {
    return this.requete<undefined>(
      `/groupes/${encodeURIComponent(groupeId)}/messages/${encodeURIComponent(messageId)}`,
      { methode: 'DELETE', authentifie: true },
    );
  }

  /** Supprime une proposition d'activité. Réservé à son auteur et à l'administrateur du groupe. */
  supprimerProposition(groupeId: string, propositionId: string): Promise<void> {
    return this.requete<undefined>(
      `/groupes/${encodeURIComponent(groupeId)}/propositions/${encodeURIComponent(propositionId)}`,
      { methode: 'DELETE', authentifie: true },
    );
  }

  /** Enregistre une dépense du groupe, répartie à parts égales. Réservé aux membres. */
  creerDepense(groupeId: string, depense: CreationDepense): Promise<Depense> {
    return this.requete<Depense>(`/groupes/${encodeURIComponent(groupeId)}/depenses`, {
      methode: 'POST',
      corps: depense,
      authentifie: true,
    });
  }

  /** Remplace une dépense du groupe. Réservé à son auteur et à l'administrateur. */
  modifierDepense(
    groupeId: string,
    depenseId: string,
    depense: ModificationDepense,
  ): Promise<Depense> {
    return this.requete<Depense>(
      `/groupes/${encodeURIComponent(groupeId)}/depenses/${encodeURIComponent(depenseId)}`,
      { methode: 'PUT', corps: depense, authentifie: true },
    );
  }

  /** Supprime une dépense du groupe. Réservé à son auteur et à l'administrateur. */
  supprimerDepense(groupeId: string, depenseId: string): Promise<void> {
    return this.requete<undefined>(
      `/groupes/${encodeURIComponent(groupeId)}/depenses/${encodeURIComponent(depenseId)}`,
      { methode: 'DELETE', authentifie: true },
    );
  }

  /** Ajoute au groupe le compte de ce pseudo. Réservé à l'admin. */
  ajouterMembre(groupeId: string, ajout: AjoutMembre): Promise<MembreAjoute> {
    return this.requete<MembreAjoute>(`/groupes/${encodeURIComponent(groupeId)}/membres`, {
      methode: 'POST',
      corps: ajout,
      authentifie: true,
    });
  }

  /** Retire un membre du groupe (retrait logique, ses dépenses restent). Réservé à l'admin. */
  retirerMembre(groupeId: string, utilisateurId: string): Promise<void> {
    return this.requete<undefined>(
      `/groupes/${encodeURIComponent(groupeId)}/membres/${encodeURIComponent(utilisateurId)}`,
      { methode: 'DELETE', authentifie: true },
    );
  }

  /** Donne le rôle d'administrateur à un autre membre actif. Réservé à l'admin (T02.7). */
  transfererAdmin(groupeId: string, transfert: TransfertAdmin): Promise<void> {
    return this.requete<undefined>(`/groupes/${encodeURIComponent(groupeId)}/admin`, {
      methode: 'POST',
      corps: transfert,
      authentifie: true,
    });
  }

  /** Quitte le groupe ; s'il ne restait que l'utilisateur connecté (admin), le groupe est supprimé. */
  quitterGroupe(groupeId: string): Promise<void> {
    return this.requete<undefined>(`/groupes/${encodeURIComponent(groupeId)}/quitter`, {
      methode: 'POST',
      authentifie: true,
    });
  }

  /** Rejoint le groupe d'un lien d'invitation (le code est validé par l'API). */
  accepterInvitation(code: string): Promise<AdhesionInvitation> {
    return this.requete<AdhesionInvitation>(`/invitations/${encodeURIComponent(code)}/accepter`, {
      methode: 'POST',
      authentifie: true,
    });
  }

  /**
   * Jeton d'accès pour le handshake temps réel, renouvelé s'il manque ou si `renouveler`
   * (le serveur a refusé ou coupé la connexion). null si le réseau manque ou si la session
   * est finie (le rappel de session perdue est alors appelé, comme pour une requête).
   */
  async jetonTempsReel(renouveler = false): Promise<string | null> {
    if (renouveler || !this.jetonAcces) {
      const issue = await this.renouveler();
      if (issue === 'refuse') this.surSessionPerdue();
      if (issue !== 'ok') return null;
    }
    return this.jetonAcces;
  }

  async requete<T = unknown>(chemin: string, options: OptionsRequete = {}): Promise<T> {
    const reponse = await this.envoyer(chemin, options);
    if (reponse.status !== 401 || !options.authentifie) return this.lireReponse<T>(reponse);
    const issue = await this.renouveler();
    if (issue === 'ok') return this.lireReponse<T>(await this.envoyer(chemin, options));
    // Seul un refus du serveur met fin à la session ; une panne réseau la conserve.
    if (issue === 'reseau') throw erreurReseau();
    this.surSessionPerdue();
    return this.lireReponse<T>(reponse);
  }

  /** Un seul renouvellement à la fois : les requêtes simultanées attendent le même. */
  private renouveler(): Promise<Renouvellement> {
    this.renouvellementEnCours ??= this.faireRenouvellement().finally(() => {
      this.renouvellementEnCours = null;
    });
    return this.renouvellementEnCours;
  }

  private async faireRenouvellement(): Promise<Renouvellement> {
    const generation = this.generation;
    const jeton = await this.stockage.lire();
    if (!jeton) return 'refuse';
    try {
      const jetons = await this.requete<JetonsSession>('/auth/rafraichir', {
        methode: 'POST',
        corps: { jetonRafraichissement: jeton },
      });
      // Déconnecté pendant le renouvellement : les nouveaux jetons ne sont pas gardés.
      if (generation !== this.generation) return 'refuse';
      await this.enregistrer(jetons);
      return 'ok';
    } catch (err) {
      // Refus du serveur : la session est finie. Autre erreur : on garde le jeton pour plus tard.
      if (err instanceof ErreurClientApi && err.statut === 401) {
        this.jetonAcces = null;
        // shortcut: sans session, le téléphone ne peut pas être retiré côté serveur ; il passera
        // au prochain compte connecté (jeton unique) ou sera nettoyé par Expo.
        this.jetonAppareil = null;
        await this.stockage.effacer();
        return 'refuse';
      }
      return 'reseau';
    }
  }

  private async enregistrer(jetons: JetonsSession): Promise<void> {
    this.jetonAcces = jetons.jetonAcces;
    await this.stockage.ecrire(jetons.jetonRafraichissement);
  }

  private async envoyer(chemin: string, options: OptionsRequete): Promise<Response> {
    const entetes: Record<string, string> = { Accept: 'application/json' };
    if (options.corps !== undefined) entetes['Content-Type'] = 'application/json';
    if (this.versionApp) entetes[ENTETE_VERSION_APP] = this.versionApp;
    if (options.authentifie && this.jetonAcces) {
      entetes.Authorization = `Bearer ${this.jetonAcces}`;
    }
    try {
      return await this.fetchFn(`${this.urlBase}${chemin}`, {
        method: options.methode ?? 'GET',
        headers: entetes,
        body: options.corps === undefined ? undefined : JSON.stringify(options.corps),
      });
    } catch {
      throw erreurReseau();
    }
  }

  private async lireReponse<T>(reponse: Response): Promise<T> {
    if (reponse.status === 204) return undefined as T;
    const corps: unknown = await reponse.json().catch(() => null);
    if (reponse.ok) return corps as T;
    const erreur = (corps as { erreur?: { code?: string; message?: string } } | null)?.erreur;
    if (erreur?.code === CODE_MISE_A_JOUR_REQUISE) this.surMiseAJourRequise();
    throw new ErreurClientApi(
      reponse.status,
      erreur?.code ?? 'ERREUR_INCONNUE',
      erreur?.message ?? 'Une erreur est survenue. Réessaie.',
    );
  }
}

function erreurReseau(): ErreurClientApi {
  return new ErreurClientApi(0, 'RESEAU', 'Connexion au serveur impossible. Réessaie.');
}
