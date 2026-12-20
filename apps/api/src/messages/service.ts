import { type ListeMessages, type Message, MESSAGES_PAR_PAGE } from '@allonzy/shared';

import { Prisma, type PrismaClient } from '../base';
import { ErreurApi } from '../erreurs';
import { cleMiniature, type StockagePhotos } from '../photos/stockage';

/** Ce que la messagerie utilise du stockage (T03.5) : les URL de lecture ; simulé dans les tests. */
export type StockageMessages = Pick<StockagePhotos, 'urlLecture'>;

/** Champs lus pour renvoyer un message : de l'auteur, seulement son identifiant et son pseudo. */
const SELECTION = {
  id: true,
  groupeId: true,
  contenu: true,
  creeLe: true,
  auteur: { select: { id: true, pseudo: true } },
  // Photo jointe (T03.5) : de quoi signer ses URL de lecture.
  photo: { select: { id: true, cle: true, miniature: true } },
  // Sondage (T03.4) : des votes, seulement qui a choisi quelle option.
  optionsSondage: {
    select: {
      id: true,
      libelle: true,
      votes: { select: { utilisateurId: true }, orderBy: { modifieLe: 'asc' } },
    },
    orderBy: { position: 'asc' },
  },
} as const;

interface MessageLu {
  id: string;
  groupeId: string;
  contenu: string;
  creeLe: Date;
  auteur: { id: string; pseudo: string };
  photo: { id: string; cle: string; miniature: boolean } | null;
  optionsSondage: { id: string; libelle: string; votes: { utilisateurId: string }[] }[];
}

function versMessageSansPhoto(m: MessageLu): Message {
  const message: Message = {
    id: m.id,
    groupeId: m.groupeId,
    contenu: m.contenu,
    creeLe: m.creeLe.toISOString(),
    auteur: { utilisateurId: m.auteur.id, pseudo: m.auteur.pseudo },
  };
  if (m.optionsSondage.length > 0) {
    message.sondage = {
      options: m.optionsSondage.map((o) => ({
        id: o.id,
        libelle: o.libelle,
        votants: o.votes.map((v) => v.utilisateurId),
      })),
    };
  }
  return message;
}

export interface OptionsMessages {
  /** Stockage des photos (T03.5) ; absent (Garage non configuré), les messages photo sont refusés. */
  stockage?: StockageMessages;
  /** Diffuse un message envoyé aux membres connectés du groupe (salon Socket.IO). */
  surMessage?: (message: Message) => void;
  /** Diffuse un message modifié (vote à un sondage, T03.4) aux membres connectés du groupe. */
  surModification?: (message: Message) => void;
  /** Diffuse le retrait d'un message par son auteur (T03.3) aux membres connectés du groupe. */
  surSuppression?: (groupeId: string, messageId: string) => void;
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

  /** Message renvoyé au mobile, avec les URL de lecture de sa photo (T03.5). */
  private async versMessage(m: MessageLu): Promise<Message> {
    const message = versMessageSansPhoto(m);
    const stockage = this.options.stockage;
    // shortcut: sans stockage configuré, la photo est omise plutôt que de refuser toute la page.
    if (m.photo && stockage) {
      const { url, expireLe } = await stockage.urlLecture(m.groupeId, m.photo.cle);
      message.photo = {
        id: m.photo.id,
        url,
        expireLe,
        // Photo ajoutée avant T07.10 : pas de miniature, la photo elle-même la remplace.
        miniature: m.photo.miniature
          ? await stockage.urlLecture(m.groupeId, cleMiniature(m.photo.cle))
          : { url, expireLe },
      };
    }
    return message;
  }

  /**
   * Enregistre puis diffuse un message. Nouvel essai avec le même `id` par le même auteur dans le
   * même groupe : le message déjà enregistré est renvoyé, sans doublon ni nouvelle diffusion.
   * Photo (T03.5) : une photo de la galerie de ce groupe ajoutée par l'auteur lui-même ; sinon 404,
   * sans dire si elle existe ailleurs.
   */
  async envoyer(
    groupeId: string,
    auteurId: string,
    envoi: { id?: string; contenu: string; options?: string[]; photoId?: string },
  ): Promise<Message> {
    if (envoi.photoId) {
      if (!this.options.stockage) {
        throw new ErreurApi(
          503,
          'STOCKAGE_INDISPONIBLE',
          'Les photos sont indisponibles pour le moment.',
        );
      }
      const photo = await this.prisma.photo.findFirst({
        where: { id: envoi.photoId, groupeId, auteurId },
        select: { id: true },
      });
      if (!photo) throw new ErreurApi(404, 'PHOTO_INTROUVABLE', 'Photo introuvable.');
    }
    let cree: MessageLu;
    try {
      cree = await this.prisma.message.create({
        data: {
          id: envoi.id,
          groupeId,
          auteurId,
          contenu: envoi.contenu,
          photoId: envoi.photoId,
          optionsSondage: envoi.options && {
            create: envoi.options.map((libelle, position) => ({ libelle, position })),
          },
        },
        select: SELECTION,
      });
    } catch (err) {
      // Photo effacée entre le contrôle et l'enregistrement : même réponse qu'une photo inconnue.
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2003') {
        throw new ErreurApi(404, 'PHOTO_INTROUVABLE', 'Photo introuvable.');
      }
      if (!(err instanceof Prisma.PrismaClientKnownRequestError) || err.code !== 'P2002') {
        throw err;
      }
      const existant = await this.prisma.message.findUnique({
        where: { id: envoi.id },
        select: SELECTION,
      });
      // Même message renvoyé : même groupe, même auteur, même texte, mêmes options et même photo.
      // Un envoi différent sous le même identifiant est refusé plutôt que de rendre l'ancien en silence.
      const options = existant?.optionsSondage.map((o) => o.libelle) ?? [];
      if (
        existant?.groupeId === groupeId &&
        existant.auteur.id === auteurId &&
        existant.contenu === envoi.contenu &&
        (existant.photo?.id ?? undefined) === envoi.photoId &&
        JSON.stringify(options) === JSON.stringify(envoi.options ?? [])
      ) {
        return this.versMessage(existant);
      }
      throw new ErreurApi(409, 'IDENTIFIANT_PRIS', 'Cet identifiant de message est déjà pris.');
    }
    const message = await this.versMessage(cree);
    this.options.surMessage?.(message);
    return message;
  }

  /**
   * Vote d'un membre à un sondage du groupe (T03.4) : un seul vote par personne, un nouveau vote
   * remplace le précédent. Rend puis diffuse le sondage à jour. Sondage ou option inconnus dans
   * ce groupe : 404, sans dire s'ils existent ailleurs.
   */
  async voter(
    groupeId: string,
    utilisateurId: string,
    messageId: string,
    optionId: string,
  ): Promise<Message> {
    const option = await this.prisma.optionSondage.findFirst({
      where: { id: optionId, messageId, message: { groupeId } },
      select: { id: true },
    });
    if (!option) {
      throw new ErreurApi(404, 'SONDAGE_INTROUVABLE', 'Sondage ou option introuvable.');
    }
    const vote = {
      where: { messageId_utilisateurId: { messageId, utilisateurId } },
      create: { messageId, utilisateurId, optionId },
      update: { optionId },
    };
    try {
      await this.prisma.voteSondage.upsert(vote);
    } catch (err) {
      // Deux premiers votes simultanés du même membre : le second devient une modification.
      if (!(err instanceof Prisma.PrismaClientKnownRequestError) || err.code !== 'P2002') {
        throw err;
      }
      await this.prisma.voteSondage.upsert(vote);
    }
    const lu = await this.prisma.message.findUniqueOrThrow({
      where: { id: messageId },
      select: SELECTION,
    });
    const message = await this.versMessage(lu);
    this.options.surModification?.(message);
    return message;
  }

  /**
   * Retrait définitif d'un message par son auteur (T03.3), sondage compris (options et votes
   * partent en cascade), puis diffusion. La condition sur l'auteur est dans la suppression même :
   * rien ne se glisse entre le contrôle et l'effacement. Message d'un autre membre : 403 ;
   * inconnu dans ce groupe (ou déjà retiré) : 404, sans dire s'il existe ailleurs.
   */
  async supprimer(groupeId: string, auteurId: string, messageId: string): Promise<void> {
    const { count } = await this.prisma.message.deleteMany({
      where: { id: messageId, groupeId, auteurId },
    });
    if (count === 0) {
      const existe = await this.prisma.message.findFirst({
        where: { id: messageId, groupeId },
        select: { id: true },
      });
      if (existe) {
        throw new ErreurApi(
          403,
          'MESSAGE_NON_SUPPRIMABLE',
          'Seul l’auteur d’un message peut le supprimer.',
        );
      }
      throw new ErreurApi(404, 'MESSAGE_INTROUVABLE', 'Message introuvable.');
    }
    this.options.surSuppression?.(groupeId, messageId);
  }

  /**
   * Une page de messages du groupe, du plus ancien au plus récent : les derniers, ou ceux qui
   * précèdent le message `avant`. Pagination par curseur (instant puis identifiant) : un message
   * arrivé entre deux pages ne décale ni ne double rien. `avant` inconnu dans ce groupe : 404.
   */
  async lister(groupeId: string, avant?: string): Promise<ListeMessages> {
    let curseur: Prisma.MessageWhereInput = {};
    if (avant) {
      // Cherché dans le groupe vérifié : l'identifiant d'un message d'un autre groupe ne révèle rien.
      const repere = await this.prisma.message.findFirst({
        where: { id: avant, groupeId },
        select: { id: true, creeLe: true },
      });
      if (!repere) throw new ErreurApi(404, 'MESSAGE_INTROUVABLE', 'Message introuvable.');
      curseur = {
        OR: [{ creeLe: { lt: repere.creeLe } }, { creeLe: repere.creeLe, id: { lt: repere.id } }],
      };
    }
    // Un message de plus que la page : s'il existe, d'autres messages précèdent la page.
    const lus = await this.prisma.message.findMany({
      where: { groupeId, ...curseur },
      select: SELECTION,
      orderBy: [{ creeLe: 'desc' }, { id: 'desc' }],
      take: MESSAGES_PAR_PAGE + 1,
    });
    const page = lus.slice(0, MESSAGES_PAR_PAGE);
    return {
      messages: await Promise.all(page.reverse().map((m) => this.versMessage(m))),
      plusAnciens: lus.length > page.length,
    };
  }
}
