import {
  CHEMIN_TEMPS_REEL,
  type EvenementsClient,
  type EvenementsServeur,
  type Message,
  schemaMessage,
  schemaMessageSupprime,
  schemaSalonGroupe,
} from '@allonzy/shared';
import { io, type ManagerOptions, type Socket, type SocketOptions } from 'socket.io-client';

export type SocketTempsReel = Socket<EvenementsServeur, EvenementsClient>;

/** Crée le socket (Socket.IO en vrai, serveur simulé dans les tests). */
export type FabriqueSocket = (
  url: string,
  options: Partial<ManagerOptions & SocketOptions>,
) => SocketTempsReel;

/** Ce que la connexion demande à la couche de données. */
export interface RappelsTempsReel {
  /** Reconnexion ou retour au premier plan : recharger ce qui a pu être manqué. */
  resynchroniser: () => void;
  /** Le serveur a retiré l'utilisateur d'un groupe, ou refuse de l'y remettre. */
  groupeRetire: (groupeId: string) => void;
  /** Un administrateur a ajouté l'utilisateur à un groupe. */
  groupeAjoute: (groupeId: string) => void;
  /** Nouveau message dans un groupe dont le salon est rejoint. */
  messageRecu: (message: Message) => void;
  /** Message modifié (sondage voté, T03.4) dans un groupe dont le salon est rejoint. */
  messageModifie: (message: Message) => void;
  /** Message retiré par son auteur (T03.3) dans un groupe dont le salon est rejoint. */
  messageSupprime: (groupeId: string, messageId: string) => void;
  /** La liste commune d'un groupe dont le salon est rejoint a changé (T06.1). */
  listeModifiee: (groupeId: string) => void;
  /** Une photo a été ajoutée à la galerie d'un groupe dont le salon est rejoint (T07.1). */
  galerieModifiee: (groupeId: string) => void;
  /** Le mot manuscrit d'un groupe dont le salon est rejoint a changé. */
  accueilModifie: (groupeId: string) => void;
}

/** Délai avant un nouvel essai quand le serveur refuse même un jeton tout juste renouvelé. */
export const ATTENTE_APRES_REFUS_MS = 30_000;
/** Une connexion coupée par le serveur avant cette durée compte comme une coupure rapide. */
export const DUREE_CONNEXION_STABLE_MS = 10_000;
/** Premier délai après des coupures rapides répétées, doublé à chaque fois (30 s au plus). */
export const ATTENTE_COUPURE_MS = 1_000;

/** Schéma, hôte et port de l'API (`https://hote:8445/api/v1` → `https://hote:8445`). */
export function origineApi(urlApi: string): string {
  const origine = /^https?:\/\/[^/?#]+/i.exec(urlApi)?.[0];
  if (!origine) throw new Error(`Adresse de l’API invalide : « ${urlApi} ».`);
  return origine;
}

/**
 * Connexion Socket.IO d'une session. Authentifiée par le jeton d'accès, relu à chaque essai.
 * - Coupure réseau : Socket.IO se reconnecte seul.
 * - Refus ou coupure par le serveur (jeton expiré) : nouvel essai avec un jeton renouvelé.
 * - À chaque reconnexion : les salons de groupe sont rejoints de nouveau et les données
 *   resynchronisées, puisque des événements ont pu être manqués.
 */
export class ConnexionTempsReel {
  private readonly socket: SocketTempsReel;
  /** Salons voulus, avec le nombre d'écrans qui les demandent. */
  private readonly groupes = new Map<string, number>();
  private renouvelerJeton = false;
  private dernierEssaiRenouvele = false;
  private dejaConnecte = false;
  private connecteDepuis = 0;
  private coupuresRapides = 0;
  /** Change à chaque essai relancé à la main : le jeton d'un essai abandonné n'est pas envoyé. */
  private essai = 0;
  private fermee = false;
  private minuterie: ReturnType<typeof setTimeout> | null = null;

  constructor(
    urlApi: string,
    obtenirJeton: (renouveler: boolean) => Promise<string | null>,
    private readonly rappels: RappelsTempsReel,
    fabrique: FabriqueSocket = io,
  ) {
    this.socket = fabrique(origineApi(urlApi), {
      path: CHEMIN_TEMPS_REEL,
      transports: ['websocket'],
      autoConnect: false,
      auth: (rappel) => {
        const renouveler = this.renouvelerJeton;
        this.renouvelerJeton = false;
        this.dernierEssaiRenouvele = renouveler;
        const essai = this.essai;
        // Sans jeton (hors ligne), le serveur refuse : le refus est traité plus bas.
        void obtenirJeton(renouveler)
          .catch(() => null)
          .then((jeton) => {
            if (essai === this.essai && !this.fermee) rappel({ jeton: jeton ?? '' });
          });
      },
    });
  }

  /** Ouvre la connexion (de nouveau après `fermer`). */
  demarrer(): void {
    this.fermee = false;
    this.essai += 1;
    this.ecouter();
    this.socket.connect();
  }

  /** Retour de l'app au premier plan : reconnexion immédiate, ou resynchronisation si connecté. */
  premierPlan(): void {
    if (this.fermee) return;
    if (this.socket.connected) {
      this.rappels.resynchroniser();
      return;
    }
    this.annulerRelance();
    this.essai += 1;
    // Coupe l'attente de Socket.IO entre deux essais : on réessaie tout de suite.
    this.socket.disconnect();
    this.socket.connect();
  }

  /** Demande le salon d'un groupe ; la fonction rendue le libère (quand l'écran se ferme). */
  rejoindreGroupe(groupeId: string): () => void {
    const nombre = this.groupes.get(groupeId) ?? 0;
    this.groupes.set(groupeId, nombre + 1);
    if (nombre === 0 && this.socket.connected) void this.rejoindre(groupeId);
    let libere = false;
    return () => {
      if (libere) return;
      libere = true;
      const reste = (this.groupes.get(groupeId) ?? 0) - 1;
      if (reste > 0) {
        this.groupes.set(groupeId, reste);
        return;
      }
      if (!this.groupes.delete(groupeId)) return;
      if (this.socket.connected) this.socket.emit('groupe:quitter', { groupeId }, () => undefined);
    };
  }

  /** Déconnexion de l'utilisateur (ou démontage) : ferme la connexion sans nouvel essai. */
  fermer(): void {
    this.fermee = true;
    this.essai += 1;
    this.annulerRelance();
    this.groupes.clear();
    this.socket.removeAllListeners();
    this.socket.disconnect();
  }

  private ecouter(): void {
    this.socket.removeAllListeners();
    this.socket.on('connect', () => {
      this.connecteDepuis = Date.now();
      const salons = [...this.groupes.keys()].map((groupeId) => this.rejoindre(groupeId));
      if (!this.dejaConnecte) {
        this.dejaConnecte = true;
        return;
      }
      // Relire seulement une fois dans les salons : rien ne se perd entre la relecture et l'entrée.
      void Promise.all(salons).then(() => {
        if (!this.fermee) this.rappels.resynchroniser();
      });
    });
    this.socket.on('connect_error', () => {
      // Socket encore actif : panne réseau, Socket.IO réessaie seul.
      if (this.socket.active) return;
      // Refus du serveur : jeton expiré ou invalide.
      this.relancer(this.dernierEssaiRenouvele ? ATTENTE_APRES_REFUS_MS : 0);
    });
    this.socket.on('disconnect', (raison) => {
      // Coupure par le serveur (expiration du jeton) : Socket.IO ne se reconnecte pas seul.
      if (raison !== 'io server disconnect') return;
      // Coupures rapides répétées (horloge décalée, autre motif) : attente croissante, sans boucle.
      const rapide = Date.now() - this.connecteDepuis < DUREE_CONNEXION_STABLE_MS;
      this.coupuresRapides = rapide ? this.coupuresRapides + 1 : 0;
      this.relancer(
        this.coupuresRapides === 0
          ? 0
          : Math.min(ATTENTE_COUPURE_MS * 2 ** (this.coupuresRapides - 1), ATTENTE_APRES_REFUS_MS),
      );
    });
    this.socket.on('groupe:retire', (corps) => {
      const lu = schemaSalonGroupe.safeParse(corps);
      if (!lu.success) return;
      this.groupes.delete(lu.data.groupeId);
      this.rappels.groupeRetire(lu.data.groupeId);
    });
    this.socket.on('groupe:ajoute', (corps) => {
      const lu = schemaSalonGroupe.safeParse(corps);
      if (lu.success) this.rappels.groupeAjoute(lu.data.groupeId);
    });
    this.socket.on('message:nouveau', (corps) => {
      // Relu comme toute entrée : un message mal formé ou d'un salon quitté est ignoré.
      const lu = schemaMessage.safeParse(corps);
      if (lu.success && this.groupes.has(lu.data.groupeId)) this.rappels.messageRecu(lu.data);
    });
    this.socket.on('message:modifie', (corps) => {
      const lu = schemaMessage.safeParse(corps);
      if (lu.success && this.groupes.has(lu.data.groupeId)) this.rappels.messageModifie(lu.data);
    });
    this.socket.on('message:supprime', (corps) => {
      const lu = schemaMessageSupprime.safeParse(corps);
      if (lu.success && this.groupes.has(lu.data.groupeId)) {
        this.rappels.messageSupprime(lu.data.groupeId, lu.data.messageId);
      }
    });
    this.socket.on('liste:modifiee', (corps) => {
      const lu = schemaSalonGroupe.safeParse(corps);
      if (lu.success && this.groupes.has(lu.data.groupeId)) {
        this.rappels.listeModifiee(lu.data.groupeId);
      }
    });
    this.socket.on('galerie:modifiee', (corps) => {
      const lu = schemaSalonGroupe.safeParse(corps);
      if (lu.success && this.groupes.has(lu.data.groupeId)) {
        this.rappels.galerieModifiee(lu.data.groupeId);
      }
    });
    this.socket.on('accueil:modifie', (corps) => {
      const lu = schemaSalonGroupe.safeParse(corps);
      if (lu.success && this.groupes.has(lu.data.groupeId)) {
        this.rappels.accueilModifie(lu.data.groupeId);
      }
    });
  }

  /** Rejoint un salon ; la promesse se résout à l'accusé, quel qu'il soit. */
  private rejoindre(groupeId: string): Promise<void> {
    return new Promise((resoudre) => {
      this.socket.emit('groupe:rejoindre', { groupeId }, (reponse) => {
        resoudre();
        // shortcut: les autres échecs (débit, erreur interne) attendent la prochaine reconnexion.
        if (reponse.ok || reponse.erreur.code !== 'ACCES_REFUSE') return;
        if (!this.groupes.delete(groupeId)) return;
        this.rappels.groupeRetire(groupeId);
      });
    });
  }

  private relancer(delai: number): void {
    if (this.fermee) return;
    this.renouvelerJeton = true;
    this.annulerRelance();
    this.minuterie = setTimeout(() => {
      this.minuterie = null;
      if (!this.fermee && !this.socket.connected) this.socket.connect();
    }, delai);
  }

  private annulerRelance(): void {
    if (this.minuterie) clearTimeout(this.minuterie);
    this.minuterie = null;
  }
}
