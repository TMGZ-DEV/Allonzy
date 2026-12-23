import type { Server as ServeurHttp } from 'node:http';

import {
  type AccuseTempsReel,
  CHEMIN_TEMPS_REEL,
  type EvenementsClient,
  type EvenementsServeur,
  type Message,
  schemaAuthTempsReel,
  schemaSalonGroupe,
} from '@allonzy/shared';
import type { Logger } from 'pino';
import { Server, type Socket } from 'socket.io';

import type { JetonsAcces } from '../auth/jetons';
import type { PrismaClient } from '../base';
import { trouverAdhesion } from '../groupes/acces';

interface DonneesSocket {
  utilisateurId: string;
  /** Expiration du jeton d'accès du handshake (ms depuis l'epoch). */
  expireLe: number;
}

export type ServeurTempsReel = Server<
  EvenementsClient,
  EvenementsServeur,
  Record<string, never>,
  DonneesSocket
>;
type SocketTempsReel = Socket<
  EvenementsClient,
  EvenementsServeur,
  Record<string, never>,
  DonneesSocket
>;

export interface OptionsTempsReel {
  prisma: PrismaClient;
  jetonsAcces: JetonsAcces;
  logger: Logger;
  /** Mêmes origines web que l'API HTTP ; le client natif n'envoie pas d'en-tête Origin. */
  originesCors?: readonly string[];
}

/** Taille maximale d'un message Socket.IO : comme les corps JSON de l'API (100 ko). */
const TAILLE_MAX_MESSAGE = 100_000;
/** Limite de débit par connexion : 30 événements par fenêtre de 10 s. */
export const LIMITE_EVENEMENTS = 30;
const FENETRE_MS = 10_000;

export const salonGroupe = (groupeId: string) => `groupe:${groupeId}`;
const salonUtilisateur = (utilisateurId: string) => `utilisateur:${utilisateurId}`;

function echec(code: Extract<AccuseTempsReel, { ok: false }>['erreur']['code'], message: string) {
  return { ok: false, erreur: { code, message } } as const;
}

/**
 * Branche Socket.IO sur le serveur HTTP de l'API. Connexion refusée sans jeton d'accès valide ;
 * coupée à l'expiration du jeton (le client se reconnecte avec un jeton renouvelé).
 * Un salon par groupe, rejoint par `groupe:rejoindre` après contrôle de l'adhésion active.
 */
export function creerTempsReel(
  serveurHttp: ServeurHttp,
  { prisma, jetonsAcces, logger, originesCors = [] }: OptionsTempsReel,
): ServeurTempsReel {
  const origines = new Set(originesCors);
  const io: ServeurTempsReel = new Server(serveurHttp, {
    path: CHEMIN_TEMPS_REEL,
    serveClient: false,
    maxHttpBufferSize: TAILLE_MAX_MESSAGE,
    cors: { origin: [...originesCors] },
    // Comme l'API HTTP : refus de toute origine web non listée (le WebSocket ignore CORS).
    allowRequest: (req, rappel) => {
      const origine = req.headers.origin;
      rappel(null, origine === undefined || origines.has(origine));
    },
  });

  io.use((socket, next) => {
    const auth = schemaAuthTempsReel.safeParse(socket.handshake.auth);
    if (!auth.success) {
      next(new Error('NON_AUTHENTIFIE'));
      return;
    }
    jetonsAcces
      .lire(auth.data.jeton)
      .then((jeton) => {
        if (!jeton) {
          next(new Error('NON_AUTHENTIFIE'));
          return;
        }
        socket.data = jeton;
        next();
      })
      .catch(next);
  });

  io.on('connection', (socket) => {
    // Coupure à l'expiration : la connexion ne survit pas au jeton qui l'a ouverte.
    const minuterie = setTimeout(
      () => socket.disconnect(true),
      Math.max(0, socket.data.expireLe - Date.now()),
    );
    socket.once('disconnect', () => {
      clearTimeout(minuterie);
    });
    void socket.join(salonUtilisateur(socket.data.utilisateurId));
    const limite = limiteur();

    socket.on('groupe:rejoindre', (corps, accuse) => {
      traiter(socket, limite, corps, accuse, async (groupeId) => {
        const refus = echec('ACCES_REFUSE', 'Tu n’as pas accès à ce groupe.');
        // Même réponse que le groupe existe ou non.
        if (!(await trouverAdhesion(prisma, groupeId, socket.data.utilisateurId))) return refus;
        await socket.join(salonGroupe(groupeId));
        // Second contrôle après le join : une exclusion (retirerDuGroupe) passée entre les deux
        // n'aurait pas retiré ce socket, encore hors du salon.
        if (!(await trouverAdhesion(prisma, groupeId, socket.data.utilisateurId))) {
          await socket.leave(salonGroupe(groupeId));
          return refus;
        }
        return { ok: true };
      });
    });

    socket.on('groupe:quitter', (corps, accuse) => {
      traiter(socket, limite, corps, accuse, async (groupeId) => {
        await socket.leave(salonGroupe(groupeId));
        return { ok: true };
      });
    });
  });

  /** Valide le corps, applique la limite de débit, puis répond par l'accusé (ignoré s'il manque). */
  function traiter(
    socket: SocketTempsReel,
    limite: () => boolean,
    corps: unknown,
    accuse: unknown,
    action: (groupeId: string) => Promise<AccuseTempsReel>,
  ): void {
    if (typeof accuse !== 'function') return;
    const repondre = accuse as (r: AccuseTempsReel) => void;
    if (!limite()) {
      repondre(echec('TROP_DE_REQUETES', 'Trop de requêtes, réessaie dans quelques secondes.'));
      return;
    }
    const entree = schemaSalonGroupe.safeParse(corps);
    if (!entree.success) {
      repondre(echec('ENTREE_INVALIDE', 'Identifiant de groupe invalide.'));
      return;
    }
    action(entree.data.groupeId)
      .then(repondre)
      .catch((err: unknown) => {
        logger.error({ err, socketId: socket.id }, 'événement temps réel en échec');
        repondre(echec('ERREUR_INTERNE', 'Erreur interne, réessaie plus tard.'));
      });
  }

  return io;
}

// shortcut: compteur en mémoire par connexion (un seul processus d'API), fenêtre fixe.
function limiteur(): () => boolean {
  let debut = Date.now();
  let compte = 0;
  return () => {
    const maintenant = Date.now();
    if (maintenant - debut >= FENETRE_MS) {
      debut = maintenant;
      compte = 0;
    }
    compte += 1;
    return compte <= LIMITE_EVENEMENTS;
  };
}

/**
 * Retire toutes les connexions d'un utilisateur du salon d'un groupe et les en avertit.
 * À appeler quand un membre est exclu ou quitte le groupe (T02.3, T02.6).
 */
export function retirerDuGroupe(io: ServeurTempsReel, groupeId: string, utilisateurId: string) {
  const connexions = io.in(salonUtilisateur(utilisateurId));
  connexions.socketsLeave(salonGroupe(groupeId));
  connexions.emit('groupe:retire', { groupeId });
}

/** Avertit toutes les connexions d'un utilisateur qu'il a été ajouté à un groupe (T02.2). */
export function signalerAjout(io: ServeurTempsReel, groupeId: string, utilisateurId: string) {
  io.in(salonUtilisateur(utilisateurId)).emit('groupe:ajoute', { groupeId });
}

/**
 * Diffuse un nouveau message à toutes les connexions du salon de son groupe, auteur compris
 * (ses autres appareils). Seuls les membres actifs entrent dans le salon, et un membre retiré
 * en sort (`retirerDuGroupe`).
 */
export function diffuserMessage(io: ServeurTempsReel, message: Message) {
  io.to(salonGroupe(message.groupeId)).emit('message:nouveau', message);
}

/** Diffuse un message modifié (sondage voté, T03.4) au salon de son groupe, comme un nouveau. */
export function diffuserModification(io: ServeurTempsReel, message: Message) {
  io.to(salonGroupe(message.groupeId)).emit('message:modifie', message);
}

/** Diffuse au salon du groupe qu'un message a été retiré par son auteur (T03.3). */
export function diffuserSuppression(io: ServeurTempsReel, groupeId: string, messageId: string) {
  io.to(salonGroupe(groupeId)).emit('message:supprime', { groupeId, messageId });
}

/**
 * Avertit le salon du groupe que sa liste commune a changé (T06.1). Seul l'identifiant du groupe
 * part : chaque client relit la liste par l'API, qui contrôle son accès.
 */
export function signalerListeModifiee(io: ServeurTempsReel, groupeId: string) {
  io.to(salonGroupe(groupeId)).emit('liste:modifiee', { groupeId });
}

/** Prévient les membres présents dans le salon qu'une photo a été ajoutée à la galerie (T07.1). */
export function signalerGalerieModifiee(io: ServeurTempsReel, groupeId: string) {
  io.to(salonGroupe(groupeId)).emit('galerie:modifiee', { groupeId });
}

/** Avertit le salon du groupe que son mot d'accueil a changé : chaque client relit l'accueil. */
export function signalerAccueilModifie(io: ServeurTempsReel, groupeId: string) {
  io.to(salonGroupe(groupeId)).emit('accueil:modifie', { groupeId });
}

/** Coupe toutes les connexions d'un utilisateur (sessions fermées par un nouveau mot de passe). */
export function fermerConnexions(io: ServeurTempsReel, utilisateurId: string) {
  io.in(salonUtilisateur(utilisateurId)).disconnectSockets(true);
}
