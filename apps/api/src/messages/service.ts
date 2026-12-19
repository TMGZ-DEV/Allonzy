import { type ListeMessages, type Message, MESSAGES_PAR_PAGE } from '@allonzy/shared';

import type { PrismaClient } from '../base';

/** Champs lus pour renvoyer un message : de l'auteur, seulement son identifiant et son pseudo. */
const SELECTION = {
  id: true,
  groupeId: true,
  contenu: true,
  creeLe: true,
  auteur: { select: { id: true, pseudo: true } },
} as const;

interface MessageLu {
  id: string;
  groupeId: string;
  contenu: string;
  creeLe: Date;
  auteur: { id: string; pseudo: string };
}

function versMessage(m: MessageLu): Message {
  return {
    id: m.id,
    groupeId: m.groupeId,
    contenu: m.contenu,
    creeLe: m.creeLe.toISOString(),
    auteur: { utilisateurId: m.auteur.id, pseudo: m.auteur.pseudo },
  };
}

export interface OptionsMessages {
  /** Diffuse un message envoyé aux membres connectés du groupe (salon Socket.IO). */
  surMessage?: (message: Message) => void;
}

/**
 * Messagerie d'un groupe. Le contrôle d'adhésion est fait par la route (`exigerMembre`) :
 * le groupe et l'auteur viennent toujours de l'adhésion vérifiée, jamais du client.
 */
export class ServiceMessages {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly options: OptionsMessages = {},
  ) {}

  async envoyer(groupeId: string, auteurId: string, contenu: string): Promise<Message> {
    const message = versMessage(
      await this.prisma.message.create({
        data: { groupeId, auteurId, contenu },
        select: SELECTION,
      }),
    );
    this.options.surMessage?.(message);
    return message;
  }

  /**
   * Derniers messages du groupe, du plus ancien au plus récent.
   * shortcut: pas de pagination vers l'historique ancien, prévue par T03.2 (#14).
   */
  async lister(groupeId: string): Promise<ListeMessages> {
    const derniers = await this.prisma.message.findMany({
      where: { groupeId },
      select: SELECTION,
      orderBy: [{ creeLe: 'desc' }, { id: 'desc' }],
      take: MESSAGES_PAR_PAGE,
    });
    return { messages: derniers.reverse().map(versMessage) };
  }
}
