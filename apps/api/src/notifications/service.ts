import { type Depense, formaterMontant, type Message } from '@allonzy/shared';
import type { Logger } from 'pino';

import type { PrismaClient } from '../base';
import { type EnvoyeurPush, type IssuePush, JETON_INVALIDE, type MessagePush } from './expo';

/** Événement qui déclenche une notification (T11.1 messages, T11.2 dépenses). */
type TypeNotification = 'message' | 'depense';

/** Texte d'un nouveau message : générique, jamais son contenu ni son auteur. */
export const TEXTE_MESSAGE = 'Nouveau message';

/**
 * Titre écrit par un membre, rendu inoffensif : une seule ligne, sans guillemets « » (il ne peut
 * pas imiter le montant qui le suit) ni caractère invisible ou de direction. Le liant U+200D
 * reste : les émojis composés en dépendent.
 */
function titreSur(titre: string): string {
  return titre
    .replace(/\s+/g, ' ')
    .replace(/(?!\u200d)[\p{Cc}\p{Cf}]/gu, '')
    .replace(/[«»]/g, '"');
}

/**
 * Texte d'une nouvelle dépense, propre à chaque participant : titre, montant total et sa seule
 * part (critère de T11.2), jamais le nom ni la part d'un autre membre.
 */
function texteDepense({ titre, montantCentimes, devise }: Depense, partCentimes: number): string {
  const total = formaterMontant(montantCentimes, devise);
  const part = formaterMontant(partCentimes, devise);
  return `Nouvelle dépense « ${titreSur(titre)} » : ${total}, ta part : ${part}`;
}

/**
 * Nouveaux messages : au plus une notification par membre et par groupe dans ce délai. Le texte
 * étant générique, la première prévient déjà des messages qui la suivent de près.
 */
export const DELAI_ENTRE_MESSAGES_MS = 30 * 1000;

/**
 * Nouvelles dépenses : chacune a son propre texte, donc pas d'espacement, mais un plafond par
 * membre et par groupe. Large pour une saisie groupée en fin de journée, il freine un abus.
 */
export const DEPENSES_MAX_PAR_FENETRE = 20;
export const FENETRE_DEPENSES_MS = 15 * 60 * 1000;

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
  /** Notifications de dépense de la fenêtre en cours, par groupe et membre (même `shortcut`). */
  private readonly depensesRecentes = new Map<string, { debut: number; nombre: number }>();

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

  /** Nouveau message (T11.1) : prévient le groupe, sauf l'auteur du message. Ne rejette jamais. */
  async notifierMessage({ groupeId, auteur }: Message): Promise<void> {
    await this.proteger(groupeId, async () => {
      const joignables = await this.joignables(groupeId, { not: auteur.utilisateurId });
      const appareils = this.espacerMessages(groupeId, joignables);
      await this.envoyer('message', groupeId, appareils, () => TEXTE_MESSAGE);
    });
  }

  /**
   * Nouvelle dépense (T11.2) : prévient ses seuls participants, sauf la personne qui l'a saisie,
   * chacun avec sa part. Le payeur n'est prévenu que s'il participe. Ne rejette jamais.
   */
  async notifierDepense(groupeId: string, auteurId: string, depense: Depense): Promise<void> {
    await this.proteger(groupeId, async () => {
      const textes = new Map(
        depense.participants
          .filter((p) => p.utilisateurId !== auteurId)
          .map((p) => [p.utilisateurId, texteDepense(depense, p.partCentimes)]),
      );
      if (textes.size === 0) return;
      const joignables = await this.joignables(groupeId, { in: [...textes.keys()] });
      const appareils = this.plafonnerDepenses(groupeId, joignables);
      await this.envoyer('depense', groupeId, appareils, (id) => textes.get(id));
    });
  }

  /** L'action est déjà enregistrée : une notification en échec est journalisée, jamais rejetée. */
  private async proteger(groupeId: string, envoi: () => Promise<void>): Promise<void> {
    try {
      await envoi();
    } catch (err) {
      this.logger.error({ err, groupeId }, 'notification non envoyée');
    }
  }

  /** Téléphones des membres actifs du groupe, parmi `utilisateurId`, qui n'ont pas coupé ses notifications. */
  private joignables(groupeId: string, utilisateurId: { in: string[] } | { not: string }) {
    return this.prisma.appareilNotification.findMany({
      where: {
        utilisateurId,
        utilisateur: {
          supprimeLe: null,
          groupes: { some: { groupeId, partiLe: null, notificationsCoupees: false } },
        },
      },
      select: { jeton: true, utilisateurId: true },
    });
  }

  /**
   * Envoie à chaque téléphone le texte de son propriétaire, sous le nom du groupe. Les données
   * jointes se limitent au type et au groupe. Sans texte, le téléphone n'est pas prévenu.
   */
  private async envoyer(
    type: TypeNotification,
    groupeId: string,
    appareils: readonly { jeton: string; utilisateurId: string }[],
    texte: (utilisateurId: string) => string | undefined,
  ): Promise<void> {
    if (appareils.length === 0) return;
    const groupe = await this.prisma.groupe.findUnique({
      where: { id: groupeId },
      select: { nom: true },
    });
    if (!groupe) return;
    const messages = appareils.flatMap(({ jeton, utilisateurId }): MessagePush[] => {
      const body = texte(utilisateurId);
      if (body === undefined) return [];
      return [{ to: jeton, title: groupe.nom, body, data: { type, groupeId }, sound: 'default' }];
    });
    const issues = await this.envoyeur.envoyer(messages);
    const jetons = messages.map((m) => m.to);
    await this.nettoyer(jetons, issues);
    this.suivreRecus(jetons, issues);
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

  /** Écarte les membres qui ont atteint le plafond de dépenses de ce groupe, et compte les autres. */
  private plafonnerDepenses<T extends { utilisateurId: string }>(
    groupeId: string,
    appareils: readonly T[],
  ): T[] {
    const maintenant = this.maintenant();
    for (const [cle, { debut }] of this.depensesRecentes) {
      if (maintenant - debut >= FENETRE_DEPENSES_MS) this.depensesRecentes.delete(cle);
    }
    // Compté par membre, pas par téléphone : tous les téléphones d'un même membre sont prévenus.
    const aPrevenir = new Set<string>();
    for (const utilisateurId of new Set(appareils.map((a) => a.utilisateurId))) {
      const cle = `${groupeId}:${utilisateurId}`;
      const recentes = this.depensesRecentes.get(cle) ?? { debut: maintenant, nombre: 0 };
      if (recentes.nombre >= DEPENSES_MAX_PAR_FENETRE) continue;
      this.depensesRecentes.set(cle, { ...recentes, nombre: recentes.nombre + 1 });
      aPrevenir.add(utilisateurId);
    }
    return appareils.filter((a) => aPrevenir.has(a.utilisateurId));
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
