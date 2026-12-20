// Messagerie de groupe (T03.1) : contrat entre l'API et l'application mobile.
import { z } from 'zod';

import { sansCaractereNul, schemaIdentifiant, schemaInstantUtc } from './formats';

/** Longueur maximale d'un message, après retrait des espaces de début et de fin. */
export const MESSAGE_MAX = 2000;
/** Messages renvoyés par page de GET /groupes/:groupeId/messages. */
export const MESSAGES_PAR_PAGE = 50;
/** Nombre d'options d'un sondage (T03.4). */
export const SONDAGE_OPTIONS_MIN = 2;
export const SONDAGE_OPTIONS_MAX = 6;
/** Longueur maximale d'une option de sondage. */
export const OPTION_SONDAGE_MAX = 100;

const schemaLibelleOption = z
  .string('Écris une option')
  .trim()
  .min(1, 'Écris une option')
  .max(OPTION_SONDAGE_MAX, `${String(OPTION_SONDAGE_MAX)} caractères au plus`)
  .refine(sansCaractereNul, 'Caractère non autorisé');

/**
 * Corps de POST /groupes/:groupeId/messages. Un message vide (ou fait d'espaces) est refusé, sauf
 * s'il porte une photo (T03.5).
 * `id` : UUID choisi par le client et repris au nouvel essai, pour qu'un envoi arrivé dont la
 * réponse s'est perdue ne soit pas enregistré deux fois. Absent : l'API en choisit un.
 * `options` (T03.4) : le message devient un sondage, `contenu` en est la question ; de 2 à 6
 * options, sans doublon (casse ignorée).
 * `photoId` (T03.5) : une photo que l'auteur vient d'ajouter à la galerie du groupe (POST
 * /groupes/:groupeId/photos/envois puis POST /groupes/:groupeId/photos) ; une seule par message,
 * jamais sur un sondage.
 */
export const schemaEnvoiMessage = z
  .strictObject({
    id: schemaIdentifiant.optional(),
    contenu: z
      .string('Écris un message')
      .trim()
      .max(MESSAGE_MAX, `${String(MESSAGE_MAX)} caractères au plus`)
      .refine(sansCaractereNul, 'Caractère non autorisé')
      .default(''),
    options: z
      .array(schemaLibelleOption, 'Liste d’options attendue')
      .min(SONDAGE_OPTIONS_MIN, `${String(SONDAGE_OPTIONS_MIN)} options au moins`)
      .max(SONDAGE_OPTIONS_MAX, `${String(SONDAGE_OPTIONS_MAX)} options au plus`)
      .refine(
        (options) =>
          new Set(options.map((o) => o.toLocaleLowerCase('fr'))).size === options.length,
        'Deux options sont identiques',
      )
      .optional(),
    photoId: schemaIdentifiant.optional(),
  })
  .superRefine((envoi, ctx) => {
    if (envoi.contenu === '' && !envoi.photoId) {
      ctx.addIssue({ code: 'custom', path: ['contenu'], message: 'Écris un message' });
    }
    if (envoi.photoId && envoi.options) {
      ctx.addIssue({
        code: 'custom',
        path: ['photoId'],
        message: 'Un sondage ne peut pas porter de photo',
      });
    }
  });
export type EnvoiMessage = z.input<typeof schemaEnvoiMessage>;

/**
 * Message vu par un membre du groupe. `creeLe` : instant UTC ISO 8601. Schéma relu par le mobile
 * sur l'événement temps réel `message:nouveau` (le client ne fait pas confiance au serveur à l'aveugle).
 */
export const schemaMessage = z.object({
  id: schemaIdentifiant,
  groupeId: schemaIdentifiant,
  /** Vide pour une photo envoyée sans texte (T03.5). */
  contenu: z.string().max(MESSAGE_MAX),
  creeLe: schemaInstantUtc,
  auteur: z.object({ utilisateurId: schemaIdentifiant, pseudo: z.string() }),
  /**
   * Présent si le message est un sondage (T03.4) : ses options dans l'ordre, chacune avec les
   * membres qui l'ont choisie. Mêmes données pour tous : `votants` dit aussi qui a voté quoi.
   */
  sondage: z
    .object({
      options: z
        .array(
          z.object({
            id: schemaIdentifiant,
            libelle: z.string().min(1).max(OPTION_SONDAGE_MAX),
            votants: z.array(schemaIdentifiant),
          }),
        )
        .min(SONDAGE_OPTIONS_MIN)
        .max(SONDAGE_OPTIONS_MAX),
    })
    .optional(),
  /**
   * Photo jointe (T03.5), rangée aussi dans la galerie du groupe, avec ses URL de lecture de
   * courte durée (5 minutes) : le mobile relit la conversation pour en obtenir de nouvelles.
   * Absente d'un message vide : la photo a été retirée (compte de son auteur supprimé).
   */
  photo: z
    .object({
      id: schemaIdentifiant,
      url: z.string().min(1),
      expireLe: schemaInstantUtc,
      miniature: z.object({ url: z.string().min(1), expireLe: schemaInstantUtc }),
    })
    .optional(),
});
export type Message = z.infer<typeof schemaMessage>;
export type PhotoMessage = NonNullable<Message['photo']>;
export type Sondage = NonNullable<Message['sondage']>;

/**
 * Corps de PUT /groupes/:groupeId/messages/:messageId/vote (T03.4) : l'option choisie. Un nouveau
 * vote remplace le précédent ; la réponse est le sondage à jour, diffusé par `message:modifie`.
 */
export const schemaVoteSondage = z.strictObject({ optionId: schemaIdentifiant });
export type VoteSondage = z.infer<typeof schemaVoteSondage>;

/** Option choisie par un utilisateur dans un sondage, ou `null` s'il n'a pas voté. */
export function voteDe(sondage: Sondage, utilisateurId: string | undefined): string | null {
  if (!utilisateurId) return null;
  return sondage.options.find((o) => o.votants.includes(utilisateurId))?.id ?? null;
}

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

/**
 * Corps de l'événement temps réel `message:supprime` (T03.3) : l'auteur a retiré ce message du
 * groupe. Relu par le mobile avant de toucher à la liste.
 */
export const schemaMessageSupprime = z.object({
  groupeId: schemaIdentifiant,
  messageId: schemaIdentifiant,
});
export type MessageSupprime = z.infer<typeof schemaMessageSupprime>;

/** Retire un message de la liste (supprimé par son auteur, T03.3) ; absent, rien ne change. */
export function retirerMessage(messages: readonly Message[], messageId: string): Message[] {
  return messages.filter((m) => m.id !== messageId);
}

/** Remplace un message déjà présent (sondage voté, T03.4) ; absent, la liste est rendue telle quelle. */
export function remplacerMessage(messages: readonly Message[], message: Message): Message[] {
  return messages.map((m) => (m.id === message.id ? message : m));
}
