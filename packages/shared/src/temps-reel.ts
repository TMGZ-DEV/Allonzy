// Contrat du temps réel (Socket.IO) entre l'API et l'application mobile.
import { z } from 'zod';

import { schemaIdentifiant } from './formats';
import type { Message, MessageSupprime } from './messages';

/** Chemin Socket.IO, sous le préfixe de l'API. */
export const CHEMIN_TEMPS_REEL = '/api/v1/temps-reel';

/**
 * Authentification au handshake par le jeton d'accès. Le serveur coupe la connexion à son
 * expiration : passer `auth` en fonction pour relire le jeton renouvelé à chaque reconnexion,
 * `io(url, { path: CHEMIN_TEMPS_REEL, auth: (cb) => cb({ jeton: jetonCourant() }) })`.
 * Objet non strict : un champ ajouté plus tard ne cassera pas les anciens clients.
 */
export const schemaAuthTempsReel = z.object({ jeton: z.string().min(1).max(4096) });
export type AuthTempsReel = z.infer<typeof schemaAuthTempsReel>;

/** Corps des événements `groupe:rejoindre` et `groupe:quitter`. */
export const schemaSalonGroupe = z.strictObject({ groupeId: schemaIdentifiant });
export type SalonGroupe = z.infer<typeof schemaSalonGroupe>;

/** Accusé de réception d'un événement envoyé par le client. */
export type AccuseTempsReel =
  | { ok: true }
  | {
      ok: false;
      erreur: {
        code: 'ENTREE_INVALIDE' | 'ACCES_REFUSE' | 'TROP_DE_REQUETES' | 'ERREUR_INTERNE';
        message: string;
      };
    };

/** Événements envoyés par le client ; chacun attend un accusé `AccuseTempsReel`. */
export interface EvenementsClient {
  'groupe:rejoindre': (corps: SalonGroupe, accuse: (r: AccuseTempsReel) => void) => void;
  'groupe:quitter': (corps: SalonGroupe, accuse: (r: AccuseTempsReel) => void) => void;
}

/** Événements envoyés par le serveur (complétés par les fonctionnalités : messages, dépenses…). */
export interface EvenementsServeur {
  /** Le serveur a retiré le client du salon (membre exclu ou parti). */
  'groupe:retire': (corps: SalonGroupe) => void;
  /** Un administrateur a ajouté l'utilisateur à un groupe : sa liste de groupes est à relire. */
  'groupe:ajoute': (corps: SalonGroupe) => void;
  /** Nouveau message dans un groupe dont le client a rejoint le salon (T03.1). */
  'message:nouveau': (message: Message) => void;
  /** Message modifié dans un groupe dont le client a rejoint le salon : vote à un sondage (T03.4). */
  'message:modifie': (message: Message) => void;
  /** Message retiré par son auteur dans un groupe dont le client a rejoint le salon (T03.3). */
  'message:supprime': (corps: MessageSupprime) => void;
  /** La liste commune du groupe a changé (élément ajouté, T06.1) : elle est à relire. */
  'liste:modifiee': (corps: SalonGroupe) => void;
  /** Une photo a été ajoutée à la galerie du groupe (T07.1) : la galerie est à relire. */
  'galerie:modifiee': (corps: SalonGroupe) => void;
  /** Un membre a changé le mot du groupe : l'accueil est à relire. */
  'accueil:modifie': (corps: SalonGroupe) => void;
}
