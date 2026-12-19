// Messagerie de groupe (T03.1) : contrat entre l'API et l'application mobile.
import { z } from 'zod';

import { schemaIdentifiant, schemaInstantUtc } from './formats';

/** Longueur maximale d'un message, après retrait des espaces de début et de fin. */
export const MESSAGE_MAX = 2000;
/** Messages renvoyés par page de GET /groupes/:groupeId/messages. */
export const MESSAGES_PAR_PAGE = 50;

/**
 * Corps de POST /groupes/:groupeId/messages. Un message vide (ou fait d'espaces) est refusé.
 * `id` : UUID choisi par le client et repris au nouvel essai, pour qu'un envoi arrivé dont la
 * réponse s'est perdue ne soit pas enregistré deux fois. Absent : l'API en choisit un.
 */
export const schemaEnvoiMessage = z.strictObject({
  id: schemaIdentifiant.optional(),
  contenu: z
    .string('Écris un message')
    .trim()
    .min(1, 'Écris un message')
    .max(MESSAGE_MAX, `${String(MESSAGE_MAX)} caractères au plus`)
    // PostgreSQL refuse le caractère nul dans un texte : 400 plutôt qu'une erreur serveur.
    .refine((texte) => !texte.includes('\u0000'), 'Caractère non autorisé'),
});
export type EnvoiMessage = z.input<typeof schemaEnvoiMessage>;

/**
 * Message vu par un membre du groupe. `creeLe` : instant UTC ISO 8601. Schéma relu par le mobile
 * sur l'événement temps réel `message:nouveau` (le client ne fait pas confiance au serveur à l'aveugle).
 */
export const schemaMessage = z.object({
  id: schemaIdentifiant,
  groupeId: schemaIdentifiant,
  contenu: z.string().min(1).max(MESSAGE_MAX),
  creeLe: schemaInstantUtc,
  auteur: z.object({ utilisateurId: schemaIdentifiant, pseudo: z.string() }),
});
export type Message = z.infer<typeof schemaMessage>;

/**
 * Paramètres de requête de GET /groupes/:groupeId/messages (T03.2). `avant` : identifiant d'un
 * message du groupe ; la page contient alors les messages qui le précèdent. Absent : les derniers.
 */
export const schemaLectureMessages = z.strictObject({
  avant: schemaIdentifiant.optional(),
});
export type LectureMessages = z.infer<typeof schemaLectureMessages>;

/**
 * Réponse de GET /groupes/:groupeId/messages : une page d'au plus `MESSAGES_PAR_PAGE` messages,
 * du plus ancien au plus récent. `plusAnciens` : d'autres messages précèdent cette page ; on les
 * lit en passant `avant` = identifiant du premier message de la page.
 */
export interface ListeMessages {
  messages: Message[];
  plusAnciens: boolean;
}

/** Ajoute un message à une liste triée sans le doubler (reçu par l'envoi et par le temps réel). */
export function ajouterMessage(messages: readonly Message[], message: Message): Message[] {
  if (messages.some((m) => m.id === message.id)) return [...messages];
  const liste = [...messages, message];
  // Comparaison des instants ISO UTC : l'ordre alphabétique est l'ordre chronologique.
  return liste.sort((a, b) =>
    a.creeLe === b.creeLe ? a.id.localeCompare(b.id) : a.creeLe < b.creeLe ? -1 : 1,
  );
}
