// Liens à usage unique envoyés par e-mail (T15.6) : vérification de l'adresse et mot de passe
// oublié. Seule l'empreinte SHA-256 du jeton est stockée ; le lien mène aux pages /compte/…
// servies par l'API (voir pages.ts), qui fonctionnent sans l'app installée.
import { randomBytes } from 'node:crypto';

import bcrypt from 'bcryptjs';
import type { Logger } from 'pino';

import type { ObjetJetonEmail, Prisma, PrismaClient } from '../base';
import type { Expediteur } from '../emails/expediteur';
import { emailReinitialisationMotDePasse, emailVerificationAdresse } from '../emails/modeles';
import { ErreurApi } from '../erreurs';
import { empreinte, type ControleSession } from './jetons';
import { COUT_BCRYPT } from './service';

/** Validité d'un lien de réinitialisation : 30 minutes (critère du ticket). */
export const DUREE_REINITIALISATION_MIN = 30;
/** Validité d'un lien de vérification de l'adresse : 24 heures. */
export const DUREE_VERIFICATION_H = 24;

export const CHEMIN_MOT_DE_PASSE = '/compte/mot-de-passe';
export const CHEMIN_VERIFICATION = '/compte/verifier-email';

export const lienInvalide = () =>
  new ErreurApi(400, 'LIEN_INVALIDE', 'Ce lien est invalide ou a expiré. Demandes-en un nouveau.');

export interface OptionsLiensEmail {
  prisma: PrismaClient;
  expediteur: Expediteur;
  /** Origine des pages servies par l'API (URL_LIENS), ex. https://allonzy.app. */
  urlLiens: string;
  logger: Logger;
  /** Abaissé seulement dans les tests. */
  coutBcrypt?: number;
  /** Appelé après une réinitialisation : coupe les connexions temps réel encore ouvertes. */
  surSessionsFermees?: (utilisateurId: string) => void;
}

/**
 * Session encore ouverte : compte présent, non supprimé, et jeton émis au plus tôt dans la seconde
 * où les sessions ont été fermées (`iat` est en secondes ; un jeton émis plus tôt dans cette même
 * seconde passe encore : écart assumé).
 */
export function controleSession(prisma: PrismaClient): ControleSession {
  return async (utilisateurId, emisLe) => {
    const compte = await prisma.utilisateur.findUnique({
      where: { id: utilisateurId },
      select: { supprimeLe: true, sessionsDepuis: true },
    });
    if (!compte || compte.supprimeLe) return false;
    if (!compte.sessionsDepuis) return true;
    return emisLe >= Math.floor(compte.sessionsDepuis.getTime() / 1000);
  };
}

export class ServiceLiensEmail {
  private readonly prisma: PrismaClient;
  private readonly cout: number;
  /** Envois lancés sans être attendus par la requête : suivis pour `attendreEnvois`. */
  private readonly enCours = new Set<Promise<void>>();

  constructor(private readonly options: OptionsLiensEmail) {
    this.prisma = options.prisma;
    this.cout = options.coutBcrypt ?? COUT_BCRYPT;
  }

  /**
   * Lance une tâche sans la faire attendre à la requête : la réponse part tout de suite, avec la
   * même durée que l'e-mail existe ou non. Une erreur est journalisée, jamais renvoyée.
   */
  private enArrierePlan(tache: () => Promise<void>, quoi: string): void {
    const promesse = tache()
      .catch((err: unknown) => {
        this.options.logger.error({ err }, `${quoi} : échec`);
      })
      .finally(() => this.enCours.delete(promesse));
    this.enCours.add(promesse);
  }

  /** Attend la fin des envois en cours (tests, arrêt propre). */
  async attendreEnvois(): Promise<void> {
    while (this.enCours.size > 0) await Promise.all(this.enCours);
  }

  private lien(chemin: string, jeton: string): string {
    // Jeton en paramètre de requête : le journal de l'API ne garde jamais la query string.
    return `${this.options.urlLiens.replace(/\/+$/, '')}${chemin}?jeton=${jeton}`;
  }

  private async creerJeton(
    utilisateurId: string,
    email: string,
    objet: ObjetJetonEmail,
    dureeMs: number,
  ): Promise<string> {
    const jeton = randomBytes(32).toString('base64url');
    await this.prisma.jetonEmail.create({
      data: {
        utilisateurId,
        email,
        objet,
        empreinte: empreinte(jeton),
        expireLe: new Date(Date.now() + dureeMs),
      },
      select: { id: true },
    });
    return jeton;
  }

  /** Envoi du lien de vérification, à l'inscription par e-mail (sans attendre). */
  envoyerVerification(utilisateurId: string, email: string): void {
    this.enArrierePlan(async () => {
      const jeton = await this.creerJeton(
        utilisateurId,
        email,
        'VERIFICATION_EMAIL',
        DUREE_VERIFICATION_H * 60 * 60 * 1000,
      );
      await this.options.expediteur.envoyer(
        emailVerificationAdresse({
          a: email,
          lien: this.lien(CHEMIN_VERIFICATION, jeton),
          dureeHeures: DUREE_VERIFICATION_H,
        }),
      );
    }, 'envoi de la vérification d’adresse');
  }

  /**
   * Mot de passe oublié : envoie un lien si un compte actif porte cet e-mail, y compris un compte
   * créé par Google ou Apple (il y gagne un mot de passe). Ne dit jamais si le compte existe.
   */
  demanderReinitialisation(email: string): void {
    this.enArrierePlan(async () => {
      const compte = await this.prisma.utilisateur.findFirst({
        where: { email, supprimeLe: null },
        select: { id: true, prenom: true },
      });
      if (!compte) return;
      const jeton = await this.creerJeton(
        compte.id,
        email,
        'REINITIALISATION_MOT_DE_PASSE',
        DUREE_REINITIALISATION_MIN * 60 * 1000,
      );
      await this.options.expediteur.envoyer(
        emailReinitialisationMotDePasse({
          a: email,
          prenom: compte.prenom ?? undefined,
          lien: this.lien(CHEMIN_MOT_DE_PASSE, jeton),
          dureeMinutes: DUREE_REINITIALISATION_MIN,
        }),
      );
    }, 'envoi du lien de réinitialisation');
  }

  /**
   * Lit le jeton sans le consommer : valable s'il a le bon objet, n'a pas servi, n'a pas expiré et
   * vise l'adresse actuelle d'un compte actif. Renvoie le compte visé, ou null.
   */
  private async lire(
    client: Prisma.TransactionClient | PrismaClient,
    jeton: string,
    objet: ObjetJetonEmail,
    maintenant: Date,
  ) {
    const ligne = await client.jetonEmail.findUnique({
      where: { empreinte: empreinte(jeton) },
      select: {
        id: true,
        objet: true,
        email: true,
        expireLe: true,
        utiliseLe: true,
        utilisateur: {
          select: {
            id: true,
            email: true,
            supprimeLe: true,
            emailVerifieLe: true,
            motDePasseHash: true,
          },
        },
      },
    });
    if (!ligne) return null;
    if (
      ligne.objet !== objet ||
      ligne.utiliseLe ||
      ligne.expireLe <= maintenant ||
      ligne.utilisateur.supprimeLe ||
      ligne.utilisateur.email !== ligne.email
    ) {
      return null;
    }
    return { jetonId: ligne.id, ...ligne.utilisateur };
  }

  /** Lien encore utilisable (page ouverte depuis l'e-mail), sans le consommer. */
  async estValable(jeton: string, objet: ObjetJetonEmail): Promise<boolean> {
    return (await this.lire(this.prisma, jeton, objet, new Date())) !== null;
  }

  /**
   * Consomme le jeton (une seule fois) dans la transaction donnée, ainsi que les autres liens du
   * même objet. Renvoie le compte visé, ou null si le lien ne vaut rien.
   */
  private async consommer(
    tx: Prisma.TransactionClient,
    jeton: string,
    objet: ObjetJetonEmail,
    maintenant: Date,
  ) {
    const compte = await this.lire(tx, jeton, objet, maintenant);
    if (!compte) return null;
    // Réclamation atomique : de deux usages simultanés du même lien, un seul passe.
    const { count } = await tx.jetonEmail.updateMany({
      where: { id: compte.jetonId, utiliseLe: null },
      data: { utiliseLe: maintenant },
    });
    if (count === 0) return null;
    await tx.jetonEmail.updateMany({
      where: { utilisateurId: compte.id, objet, utiliseLe: null },
      data: { utiliseLe: maintenant },
    });
    return compte;
  }

  /**
   * Nouveau mot de passe depuis le lien : ferme toutes les sessions (jetons de rafraichissement
   * révoqués, jetons d'accès émis avant refusés). Le lien reçu prouve aussi l'adresse e-mail.
   */
  async reinitialiser(jeton: string, motDePasse: string): Promise<void> {
    // Lien contrôlé avant le hachage bcrypt : un lien faux ne coûte pas un calcul de 12 tours.
    if (!(await this.lire(this.prisma, jeton, 'REINITIALISATION_MOT_DE_PASSE', new Date()))) {
      throw lienInvalide();
    }
    const motDePasseHash = await bcrypt.hash(motDePasse, this.cout);
    const maintenant = new Date();
    const ok = await this.prisma.$transaction(async (tx) => {
      const compte = await this.consommer(tx, jeton, 'REINITIALISATION_MOT_DE_PASSE', maintenant);
      if (!compte) return null;
      await tx.utilisateur.update({
        where: { id: compte.id },
        data: {
          motDePasseHash,
          sessionsDepuis: maintenant,
          emailVerifieLe: compte.emailVerifieLe ?? maintenant,
        },
        select: { id: true },
      });
      await tx.jetonRafraichissement.updateMany({
        where: { utilisateurId: compte.id, revoqueLe: null },
        data: { revoqueLe: maintenant },
      });
      // Les téléphones des sessions fermées ne reçoivent plus les notifications du compte (T11.1) ;
      // celui du titulaire est enregistré de nouveau à sa connexion.
      await tx.appareilNotification.deleteMany({ where: { utilisateurId: compte.id } });
      return compte.id;
    });
    if (!ok) throw lienInvalide();
    this.options.surSessionsFermees?.(ok);
  }

  /**
   * Vérification de l'adresse depuis le lien reçu à l'inscription. Le mot de passe du compte est
   * exigé : la boîte mail seule ne suffit pas. Sinon, quelqu'un qui s'inscrit avec l'adresse d'un
   * autre (mot de passe connu de lui seul) ferait vérifier son compte par la victime, puis
   * profiterait de la fusion quand elle se connecte avec Google ou Apple (T15.3). La victime, elle,
   * reprend le compte par « mot de passe oublié », qui ferme les sessions de l'intrus.
   */
  async verifierEmail(jeton: string, motDePasse: string): Promise<void> {
    const lu = await this.lire(this.prisma, jeton, 'VERIFICATION_EMAIL', new Date());
    if (!lu) throw lienInvalide();
    if (!lu.motDePasseHash || !(await bcrypt.compare(motDePasse, lu.motDePasseHash))) {
      throw new ErreurApi(400, 'MOT_DE_PASSE_INCORRECT', 'Mot de passe incorrect.');
    }
    const hashLu = lu.motDePasseHash;
    const maintenant = new Date();
    const ok = await this.prisma.$transaction(async (tx) => {
      const compte = await this.consommer(tx, jeton, 'VERIFICATION_EMAIL', maintenant);
      // Mot de passe changé entre-temps : la preuve ne vaut plus.
      if (compte?.motDePasseHash !== hashLu) return false;
      if (!compte.emailVerifieLe) {
        await tx.utilisateur.update({
          where: { id: compte.id },
          data: { emailVerifieLe: maintenant },
          select: { id: true },
        });
      }
      return true;
    });
    if (!ok) throw lienInvalide();
  }
}
