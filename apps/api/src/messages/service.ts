import { type ListeMessages, type Message, MESSAGES_PAR_PAGE } from '@allonzy/shared';

import { Prisma, type PrismaClient } from '../base';
import { ErreurApi } from '../erreurs';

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

  /**
   * Enregistre puis diffuse un message. Nouvel essai avec le même `id` par le même auteur dans le
   * même groupe : le message déjà enregistré est renvoyé, sans doublon ni nouvelle diffusion.
   */
  async envoyer(
    groupeId: string,
    auteurId: string,
    envoi: { id?: string; contenu: string },
  ): Promise<Message> {
    let cree: MessageLu;
    try {
      cree = await this.prisma.message.create({
        data: { id: envoi.id, groupeId, auteurId, contenu: envoi.contenu },
        select: SELECTION,
      });
    } catch (err) {
      if (!(err instanceof Prisma.PrismaClientKnownRequestError) || err.code !== 'P2002') {
        throw err;
      }
      const existant = await this.prisma.message.findUnique({
        where: { id: envoi.id },
        select: SELECTION,
      });
      if (existant?.groupeId === groupeId && existant.auteur.id === auteurId) {
        return versMessage(existant);
      }
      throw new ErreurApi(409, 'IDENTIFIANT_PRIS', 'Cet identifiant de message est déjà pris.');
    }
    const message = versMessage(cree);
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
