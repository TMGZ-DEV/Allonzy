import { z } from 'zod';

/** Durée de validité d'un lien d'invitation : 7 jours. */
export const DUREE_INVITATION_MS = 7 * 24 * 60 * 60 * 1000;

/** Chemin des liens d'invitation, sur le site de l'API comme dans l'app (`/invitation/<code>`). */
export const CHEMIN_INVITATION = '/invitation';

/** Code d'invitation : 16 octets aléatoires en base64url (22 caractères, 128 bits). */
export const schemaCodeInvitation = z
  .string()
  .regex(/^[A-Za-z0-9_-]{22}$/, 'Lien d’invitation invalide');

/** Réponse de POST /groupes/:groupeId/invitation : le code n'est montré qu'à sa création. */
export interface Invitation {
  code: string;
  /** Lien à partager (web : ouvre l'app si elle est installée, sinon une page de repli). */
  lien: string;
  /** Instant d'expiration (ISO 8601, UTC). */
  expireLe: string;
}

/** Réponse de POST /invitations/:code/accepter : le groupe rejoint. */
export interface AdhesionInvitation {
  groupeId: string;
}
