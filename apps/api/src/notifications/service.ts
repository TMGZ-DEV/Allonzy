import type { Message } from '@allonzy/shared';
import type { Logger } from 'pino';

import type { PrismaClient } from '../base';
import { type EnvoyeurPush, type IssuePush, JETON_INVALIDE, type MessagePush } from './expo';

/** Événement qui déclenche une notification (T11.1 messages, T11.2 dépenses). */
export type TypeNotification = 'message' | 'depense';

/**
 * Notification à envoyer. Le service écrit lui-même le texte affiché sur l'écran verrouillé :
 * le nom du groupe en titre et un intitulé générique en corps, jamais de texte de message, de
 * montant ni de donnée personnelle. Les données jointes se limitent au type et au groupe.
 */
export interface Notification {
  type: TypeNotification;
  groupeId: string;
}

/** Seuls textes affichés : aucun contenu venu d'un membre, hormis le nom du groupe. */
export const TEXTES_NOTIFICATION: Record<TypeNotification, string> = {
  message: 'Nouveau message',
  depense: 'Nouvelle dépense',
};

/**
 * Nouveaux messages : au plus une notification par membre et par groupe dans ce délai. Le texte
 * étant générique, la première prévient déjà des messages qui la suivent de près.
 */
export const DELAI_ENTRE_MESSAGES_MS = 30 * 1000;

/** Délai conseillé par Expo avant de lire les reçus de livraison. */
const DELAI_RECUS_MS = 15 * 60 * 1000;

/** Lance une tâche plus tard sans retenir le processus (remplacé dans les tests). */
export type Planifier = (tache: () => void, delaiMs: number) => void;

const planifierParDefaut: Planifier = (tache, delaiMs) => {
  setTimeout(tache, delaiMs).unref();
};

export interface OptionsNotifications {
  envoyeur: EnvoyeurPush;
  logger: Logger;
  planifier?: Planifier;
  /** Horloge en millisecondes (remplacée dans les tests). */
  maintenant?: () => number;
}

/**
 * Service commun d'envoi des notifications push (T11.0) : jetons des téléphones, réglage
 * « couper les notifications de ce groupe » et envoi par Expo Push. Un envoi n'échoue jamais
 * pour l'appelant : l'action (message, dépense) est déjà enregistrée, l'erreur est journalisée.
 */
export class ServiceNotifications {
  private readonly envoyeur: EnvoyeurPush;
  private readonly logger: Logger;
  private readonly planifier: Planifier;
  private readonly maintenant: () => number;
  /**
   * Dernière notification de message, par groupe et membre.
   * shortcut: en mémoire, donc propre à un processus et oubliée au redémarrage de l'API.
   */
  private readonly derniersMessages = new Map<string, number>();

  constructor(
    private readonly prisma: PrismaClient,
    {
      envoyeur,
      logger,
      planifier = planifierParDefaut,
      maintenant = Date.now,
    }: OptionsNotifications,
  ) {
    this.envoyeur = envoyeur;
    this.logger = logger;
    this.planifier = planifier;
    this.maintenant = maintenant;
  }

  /** Relie le téléphone au compte connecté ; un téléphone passé à un autre compte change de main. */
  async enregistrerAppareil(utilisateurId: string, jeton: string): Promise<void> {
    await this.prisma.appareilNotification.upsert({
      where: { jeton },
      create: { jeton, utilisateurId },
      update: { utilisateurId },
    });
  }

  /** Retire le téléphone du compte (déconnexion) ; sans effet s'il appartient à un autre compte. */
  async retirerAppareil(utilisateurId: string, jeton: string): Promise<void> {
    await this.prisma.appareilNotification.deleteMany({ where: { jeton, utilisateurId } });
  }

  /** Réglage du membre courant : `membreId` vient de `exigerMembre`, jamais du client. */
  async lireReglage(membreId: string): Promise<{ coupees: boolean }> {
    const membre = await this.prisma.membre.findUniqueOrThrow({
      where: { id: membreId },
      select: { notificationsCoupees: true },
    });
    return { coupees: membre.notificationsCoupees };
  }

  async modifierReglage(membreId: string, coupees: boolean): Promise<{ coupees: boolean }> {
    await this.prisma.membre.update({
      where: { id: membreId },
      data: { notificationsCoupees: coupees },
    });
    return { coupees };
  }

  /**
   * Prévient les membres actifs du groupe qui n'ont pas coupé ses notifications, sauf
   * `exclus` (l'auteur de l'action). Ne rejette jamais.
   */
  async notifierGroupe(notification: Notification, exclus: readonly string[] = []): Promise<void> {
    try {
      const joignables = await this.prisma.appareilNotification.findMany({
        where: {
          utilisateurId: { notIn: [...exclus] },
          utilisateur: {
            supprimeLe: null,
            groupes: {
              some: {
                groupeId: notification.groupeId,
                partiLe: null,
                notificationsCoupees: false,
              },
            },
          },
        },
        select: { jeton: true, utilisateurId: true },
      });
      const appareils =
        notification.type === 'message'
          ? this.espacerMessages(notification.groupeId, joignables)
          : joignables;
      if (appareils.length === 0) return;
      const groupe = await this.prisma.groupe.findUnique({
        where: { id: notification.groupeId },
        select: { nom: true },
      });
      if (!groupe) return;
      const messages: MessagePush[] = appareils.map(({ jeton }) => ({
        to: jeton,
        title: groupe.nom,
        body: TEXTES_NOTIFICATION[notification.type],
        data: { type: notification.type, groupeId: notification.groupeId },
        sound: 'default',
      }));
      const issues = await this.envoyeur.envoyer(messages);
      const jetons = messages.map((m) => m.to);
      await this.nettoyer(jetons, issues);
      this.suivreRecus(jetons, issues);
    } catch (err) {
      this.logger.error({ err, groupeId: notification.groupeId }, 'notification non envoyée');
    }
  }

  /** Écarte les membres déjà prévenus d'un message de ce groupe il y a peu, et retient les autres. */
  private espacerMessages<T extends { utilisateurId: string }>(
    groupeId: string,
    appareils: readonly T[],
  ): T[] {
    const maintenant = this.maintenant();
    for (const [cle, instant] of this.derniersMessages) {
      if (maintenant - instant >= DELAI_ENTRE_MESSAGES_MS) this.derniersMessages.delete(cle);
    }
    const cle = (a: T) => `${groupeId}:${a.utilisateurId}`;
    // Filtrés avant d'être retenus : tous les téléphones d'un même membre sont prévenus.
    const aPrevenir = appareils.filter((a) => !this.derniersMessages.has(cle(a)));
    for (const a of aPrevenir) this.derniersMessages.set(cle(a), maintenant);
    return aPrevenir;
  }

  /** Nouveau message (T11.1) : prévient le groupe, sauf l'auteur du message. Ne rejette jamais. */
  async notifierMessage(message: Message): Promise<void> {
    await this.notifierGroupe({ type: 'message', groupeId: message.groupeId }, [
      message.auteur.utilisateurId,
    ]);
  }

  /** Supprime les jetons qu'Expo déclare invalides ; `issues[i]` concerne `jetons[i]`. */
  private async nettoyer(jetons: readonly string[], issues: readonly IssuePush[]): Promise<void> {
    const invalides = jetons.filter((_, i) => {
      const issue = issues[i];
      return issue?.statut === 'erreur' && issue.code === JETON_INVALIDE;
    });
    if (invalides.length > 0) {
      await this.prisma.appareilNotification.deleteMany({ where: { jeton: { in: invalides } } });
    }
  }

  /** Les erreurs d'Apple et de Google n'arrivent que dans les reçus, lus un quart d'heure après. */
  private suivreRecus(jetons: readonly string[], issues: readonly IssuePush[]): void {
    const parTicket = new Map<string, string>();
    issues.forEach((issue, i) => {
      const jeton = jetons[i];
      if (issue.statut === 'ok' && issue.id && jeton) parTicket.set(issue.id, jeton);
    });
    if (parTicket.size === 0) return;
    this.planifier(() => {
      void this.lireRecus(parTicket);
    }, DELAI_RECUS_MS);
  }

  /** Lit les reçus puis nettoie ; ne rejette jamais (lancé hors de toute requête). */
  async lireRecus(parTicket: ReadonlyMap<string, string>): Promise<void> {
    try {
      const recus = await this.envoyeur.lireRecus([...parTicket.keys()]);
      const jetons: string[] = [];
      const issues: IssuePush[] = [];
      for (const [id, issue] of recus) {
        const jeton = parTicket.get(id);
        if (jeton) {
          jetons.push(jeton);
          issues.push(issue);
        }
      }
      await this.nettoyer(jetons, issues);
    } catch (err) {
      this.logger.error({ err }, 'reçus de notifications non lus');
    }
  }
}
