// Serveur Socket.IO simulé en mémoire pour les tests (aucun appel réseau) : il joue le
// handshake (jeton d'accès), les salons de groupe, les coupures et les événements du serveur.
import type { AccuseTempsReel, SalonGroupe } from '@allonzy/shared';

import type { FabriqueSocket, SocketTempsReel } from '../temps-reel/connexion';

type Ecouteur = (...args: unknown[]) => void;
type Auth = (rappel: (donnees: { jeton: string }) => void) => void;

/** Faux socket client, relié au serveur simulé. */
export class SocketSimule {
  connected = false;
  active = false;
  private readonly ecouteurs = new Map<string, Set<Ecouteur>>();

  constructor(
    readonly serveur: ServeurTempsReelSimule,
    readonly url: string,
    readonly options: Parameters<FabriqueSocket>[1],
  ) {}

  on(evenement: string, ecouteur: Ecouteur): this {
    const liste = this.ecouteurs.get(evenement) ?? new Set();
    liste.add(ecouteur);
    this.ecouteurs.set(evenement, liste);
    return this;
  }

  removeAllListeners(): this {
    this.ecouteurs.clear();
    return this;
  }

  connect(): this {
    if (this.connected) return this;
    this.active = true;
    if (this.serveur.reseauCoupe) return this; // Socket.IO réessaiera au retour du réseau
    (this.options.auth as Auth)(({ jeton }) => {
      this.serveur.jetonsRecus.push(jeton);
      if (this.serveur.accepter(jeton)) {
        this.connected = true;
        this.declencher('connect');
      } else {
        // Refus par le middleware : Socket.IO ne réessaie pas seul.
        this.active = false;
        this.declencher('connect_error', new Error('NON_AUTHENTIFIE'));
      }
    });
    return this;
  }

  disconnect(): this {
    const etaitConnecte = this.connected;
    this.connected = false;
    this.active = false;
    this.serveur.salons.delete(this);
    if (etaitConnecte) this.declencher('disconnect', 'io client disconnect');
    return this;
  }

  emit(evenement: string, corps: SalonGroupe, accuseDirect: (r: AccuseTempsReel) => void): this {
    this.serveur.emissions.push({ evenement, groupeId: corps.groupeId });
    const accuse = (r: AccuseTempsReel) => {
      if (this.serveur.accusesDifferes)
        this.serveur.accusesEnAttente.push(() => {
          accuseDirect(r);
        });
      else accuseDirect(r);
    };
    const salons = this.serveur.salons.get(this) ?? new Set<string>();
    this.serveur.salons.set(this, salons);
    if (evenement === 'groupe:quitter') {
      salons.delete(corps.groupeId);
      accuse({ ok: true });
    } else if (this.serveur.groupesAutorises.has(corps.groupeId)) {
      salons.add(corps.groupeId);
      accuse({ ok: true });
    } else {
      accuse({ ok: false, erreur: { code: 'ACCES_REFUSE', message: 'Refusé.' } });
    }
    return this;
  }

  /** Côté serveur : coupe la connexion (jeton expiré). */
  couperParServeur(): void {
    this.connected = false;
    this.active = false;
    this.serveur.salons.delete(this);
    this.declencher('disconnect', 'io server disconnect');
  }

  /** Perte du réseau : Socket.IO garde le socket actif et réessaiera. */
  perdreReseau(): void {
    this.serveur.reseauCoupe = true;
    this.connected = false;
    this.serveur.salons.delete(this);
    this.declencher('disconnect', 'transport close');
  }

  /** Retour du réseau : la reconnexion automatique de Socket.IO aboutit. */
  retablirReseau(): void {
    this.serveur.reseauCoupe = false;
    if (this.active) this.connect();
  }

  /** Événement envoyé par le serveur. */
  recevoir(evenement: string, corps: unknown): void {
    this.declencher(evenement, corps);
  }

  /** Salons de groupe où se trouve ce socket côté serveur. */
  salons(): string[] {
    return [...(this.serveur.salons.get(this) ?? [])];
  }

  private declencher(evenement: string, ...args: unknown[]): void {
    for (const ecouteur of [...(this.ecouteurs.get(evenement) ?? [])]) ecouteur(...args);
  }
}

export class ServeurTempsReelSimule {
  /** Jetons d'accès acceptés au handshake. */
  readonly jetonsValides = new Set<string>();
  /** Groupes dont l'utilisateur est membre. */
  readonly groupesAutorises = new Set<string>();
  readonly jetonsRecus: string[] = [];
  readonly emissions: { evenement: string; groupeId: string }[] = [];
  readonly salons = new Map<SocketSimule, Set<string>>();
  readonly sockets: SocketSimule[] = [];
  reseauCoupe = false;
  /** Accusés gardés jusqu'à `libererAccuses` (réponse lente du serveur). */
  accusesDifferes = false;
  readonly accusesEnAttente: (() => void)[] = [];

  readonly fabrique: FabriqueSocket = (url, options) => {
    const socket = new SocketSimule(this, url, options);
    this.sockets.push(socket);
    return socket as unknown as SocketTempsReel;
  };

  /** Contrôle du jeton au handshake (remplaçable pour suivre l'API simulée). */
  accepter: (jeton: string) => boolean = (jeton) => this.jetonsValides.has(jeton);

  libererAccuses(): void {
    for (const accuse of this.accusesEnAttente.splice(0)) accuse();
  }

  /** Dernier socket créé. */
  get socket(): SocketSimule {
    const dernier = this.sockets.at(-1);
    if (!dernier) throw new Error('Aucun socket créé.');
    return dernier;
  }
}

/** Fabrique inerte (réseau toujours coupé) pour les tests qui ne regardent pas le temps réel. */
export function fabriqueInerte(): FabriqueSocket {
  const serveur = new ServeurTempsReelSimule();
  serveur.reseauCoupe = true;
  return serveur.fabrique;
}
