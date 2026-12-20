import { randomBytes, randomUUID } from 'node:crypto';

import {
  centresConnus,
  CONDITIONS_UTILISATION,
  type Connexion,
  type Inscription,
  type JetonsSession,
  schemaEmail,
  type UtilisateurConnecte,
} from '@allonzy/shared';
import bcrypt from 'bcryptjs';

import { type FournisseurIdentite, Prisma, type PrismaClient } from '../base';
import { ErreurApi } from '../erreurs';
import { compterVoyages } from '../profil/voyages';
import type { IdentiteApple, RevocateurApple } from './apple';
import type { IdentiteGoogle } from './google';
import {
  DUREE_ACCES_S,
  DUREE_RAFRAICHISSEMENT_MS,
  empreinte,
  type JetonsAcces,
  nouveauJetonRafraichissement,
} from './jetons';
import type { ServiceLiensEmail } from './liens-email';

/** Coût bcrypt en production (liste de vérification sécurité : 12 ou plus). */
export const COUT_BCRYPT = 12;

const identifiantsInvalides = () =>
  new ErreurApi(401, 'IDENTIFIANTS_INVALIDES', 'E-mail ou mot de passe incorrect.');
const sessionInvalide = () =>
  new ErreurApi(401, 'SESSION_INVALIDE', 'Session expirée, reconnecte-toi.');

const NOMS_FOURNISSEURS: Record<FournisseurIdentite, string> = { GOOGLE: 'Google', APPLE: 'Apple' };

/**
 * Refus de relier une identité au compte qui porte déjà cet e-mail : on indique la méthode
 * d'origine du compte (le message ne sort que si le fournisseur a prouvé posséder cet e-mail).
 */
function compteExistant(compte: {
  motDePasseHash: string | null;
  identites: { fournisseur: FournisseurIdentite }[];
}): ErreurApi {
  const methodes = compte.identites.map((i) => NOMS_FOURNISSEURS[i.fournisseur]);
  if (compte.motDePasseHash) methodes.unshift('ton e-mail et ton mot de passe');
  const methode = methodes.length > 0 ? methodes.join(' ou ') : 'ta méthode habituelle';
  return new ErreurApi(
    409,
    'COMPTE_EXISTANT',
    `Un compte existe déjà avec cet e-mail : connecte-toi avec ${methode}.`,
  );
}

/** Pseudo provisoire, remplacé à la création du profil (T01.1, #2). */
function pseudoProvisoire(): string {
  return `voyageur_${randomBytes(5).toString('hex')}`;
}

export interface OptionsAuth {
  prisma: PrismaClient;
  jetonsAcces: JetonsAcces;
  /** Abaissé seulement dans les tests. */
  coutBcrypt?: number;
  /** Absent (URL_LIENS non configurée) : aucun lien de vérification envoyé à l'inscription. */
  liensEmail?: ServiceLiensEmail | undefined;
}

export class ServiceAuth {
  private readonly prisma: PrismaClient;
  private readonly jetonsAcces: JetonsAcces;
  private readonly cout: number;
  private readonly liensEmail: ServiceLiensEmail | undefined;
  /** Empreinte comparée quand l'e-mail est inconnu : même durée de réponse que pour un vrai compte. */
  private readonly empreinteFactice: Promise<string>;

  constructor(options: OptionsAuth) {
    this.prisma = options.prisma;
    this.jetonsAcces = options.jetonsAcces;
    this.cout = options.coutBcrypt ?? COUT_BCRYPT;
    this.liensEmail = options.liensEmail;
    this.empreinteFactice = bcrypt.hash(randomBytes(16).toString('hex'), this.cout);
  }

  /**
   * Crée le compte si l'e-mail est libre. Ne dit jamais si l'e-mail existait déjà :
   * le client enchaîne avec la connexion, qui échoue sans plus de détail si le compte
   * appartenait à quelqu'un d'autre. Un compte existant (créé par Google ou Apple notamment)
   * n'est jamais modifié : aucun mot de passe ne lui est attribué ici (T15.3) ; seul un lien
   * envoyé à l'adresse (T15.6) le permettra. Un compte créé reçoit un lien de vérification de
   * son adresse, envoyé sans attendre (même durée de réponse que l'e-mail soit pris ou non).
   */
  async inscrire({ email, motDePasse }: Inscription): Promise<void> {
    const motDePasseHash = await bcrypt.hash(motDePasse, this.cout);
    for (let essai = 0; essai < 3; essai++) {
      const pseudo = pseudoProvisoire();
      try {
        const cree = await this.prisma.utilisateur.create({
          data: { email, motDePasseHash, pseudo, pseudoCle: pseudo },
          select: { id: true },
        });
        this.liensEmail?.envoyerVerification(cree.id, email);
        return;
      } catch (err) {
        if (!(err instanceof Prisma.PrismaClientKnownRequestError) || err.code !== 'P2002') {
          throw err;
        }
        const existant = await this.prisma.utilisateur.findUnique({
          where: { email },
          select: { id: true },
        });
        if (existant) return; // E-mail déjà pris : même réponse qu'un succès.
        // Sinon, collision du pseudo provisoire : on retente avec un autre.
      }
    }
    throw new Error('pseudo provisoire introuvable après 3 essais');
  }

  async connecter({ email, motDePasse }: Connexion): Promise<JetonsSession> {
    const utilisateur = await this.prisma.utilisateur.findUnique({
      where: { email },
      select: { id: true, motDePasseHash: true, supprimeLe: true },
    });
    const hash = utilisateur?.motDePasseHash ?? (await this.empreinteFactice);
    const correct = await bcrypt.compare(motDePasse, hash);
    if (!utilisateur?.motDePasseHash || utilisateur.supprimeLe || !correct) {
      throw identifiantsInvalides();
    }
    return this.emettre(utilisateur.id, randomUUID());
  }

  /**
   * Connexion par une identité Google déjà vérifiée (voir `VerificateurGoogle`). Première fois :
   * compte créé sans mot de passe, avec l'e-mail vérifié par Google et un pseudo provisoire
   * (le mobile enchaîne sur la création du profil). Si l'e-mail appartient déjà à un compte
   * dont l'e-mail est vérifié, ce compte Google lui est relié (T15.3) ; sinon refus (409)
   * invitant à se connecter avec la méthode d'origine.
   */
  async connecterAvecGoogle(identite: IdentiteGoogle): Promise<JetonsSession> {
    return this.connecterAvecIdentite(
      'GOOGLE',
      identite.sujet,
      identite.email,
      null,
      () => new ErreurApi(401, 'JETON_GOOGLE_INVALIDE', 'Connexion Google refusée.'),
    );
  }

  /**
   * Connexion par une identité Apple déjà vérifiée (voir `VerificateurApple`), mêmes règles que
   * Google. L'e-mail peut être un relais privé d'Apple. Apple ne donne le prénom qu'à la première
   * autorisation : il est gardé dans le profil à la création du compte, ignoré ensuite.
   */
  async connecterAvecApple(identite: IdentiteApple, prenom: string | null): Promise<JetonsSession> {
    return this.connecterAvecIdentite(
      'APPLE',
      identite.sujet,
      identite.email,
      prenom,
      () => new ErreurApi(401, 'JETON_APPLE_INVALIDE', 'Connexion Apple refusée.'),
    );
  }

  private async connecterAvecIdentite(
    fournisseur: FournisseurIdentite,
    sujet: string,
    emailFournisseur: string | null,
    prenom: string | null,
    jetonInvalide: () => ErreurApi,
  ): Promise<JetonsSession> {
    const cle = { fournisseur, sujet };

    for (let essai = 0; essai < 3; essai++) {
      const relie = await this.prisma.identiteExterne.findUnique({
        where: { fournisseur_sujet: cle },
        select: { utilisateur: { select: { id: true, supprimeLe: true } } },
      });
      if (relie) {
        if (relie.utilisateur.supprimeLe) throw identifiantsInvalides();
        return this.emettre(relie.utilisateur.id, randomUUID());
      }
      // Fusion ou création : un e-mail vérifié par le fournisseur est exigé.
      const email = schemaEmail.safeParse(emailFournisseur);
      if (!email.success) throw jetonInvalide();
      const existant = await this.prisma.utilisateur.findUnique({
        where: { email: email.data },
        select: {
          id: true,
          supprimeLe: true,
          emailVerifieLe: true,
          motDePasseHash: true,
          identites: { select: { fournisseur: true, sujet: true } },
        },
      });
      // Compte supprimé dont l'e-mail n'aurait pas été effacé : pas de « connecte-toi avec ton mot de passe ».
      if (existant?.supprimeLe) throw identifiantsInvalides();

      try {
        if (existant) {
          // Fusion automatique seulement si l'e-mail est vérifié des deux côtés (fournisseur et
          // compte), et jamais un second compte du même fournisseur sur un même compte Allonzy.
          // Cette identité vient d'être reliée par un appel concurrent : le tour suivant la trouve.
          if (existant.identites.some((i) => i.fournisseur === fournisseur && i.sujet === sujet)) {
            continue;
          }
          // Autre compte du même fournisseur (adresse réattribuée ?) : refus sans lister les méthodes.
          if (existant.identites.some((i) => i.fournisseur === fournisseur)) {
            throw compteExistant({ motDePasseHash: null, identites: [] });
          }
          if (!existant.emailVerifieLe) throw compteExistant(existant);
          const jetons = await this.prisma.$transaction(async (tx) => {
            // Verrou sur le compte, relu : une suppression ou un retrait de la vérification
            // concurrents passent avant ou après la fusion, jamais entre la lecture et le lien.
            const verrou = await tx.$queryRaw<{ id: string }[]>`
              SELECT "id" FROM "Utilisateur"
              WHERE "id" = ${existant.id}::uuid AND "supprimeLe" IS NULL
                AND "emailVerifieLe" IS NOT NULL AND "email" = ${email.data}
              FOR UPDATE`;
            if (verrou.length === 0) return null;
            await tx.identiteExterne.create({
              data: { ...cle, utilisateurId: existant.id },
              select: { id: true },
            });
            return this.emettre(existant.id, randomUUID(), tx);
          });
          if (!jetons) throw identifiantsInvalides();
          return jetons;
        }

        const pseudo = pseudoProvisoire();
        const cree = await this.prisma.utilisateur.create({
          data: {
            email: email.data,
            emailVerifieLe: new Date(),
            pseudo,
            pseudoCle: pseudo,
            prenom,
            identites: { create: cle },
          },
          select: { id: true },
        });
        return await this.emettre(cree.id, randomUUID());
      } catch (err) {
        if (!(err instanceof Prisma.PrismaClientKnownRequestError) || err.code !== 'P2002') {
          throw err;
        }
        // Course (même identité ou même e-mail créé en parallèle) ou pseudo déjà pris :
        // le tour suivant relit l'état de la base.
      }
    }
    throw new Error(`compte ${fournisseur} introuvable après 3 essais`);
  }

  /**
   * Révoque l'accès Apple d'un utilisateur, à appeler par la suppression du compte (T01.2, #3)
   * avec une connexion Apple fraîche : `identite` (jeton vérifié) doit être celle reliée au compte,
   * `codeAutorisation` vient de la même connexion. L'identité est ensuite déliée du compte.
   */
  async revoquerApple(
    utilisateurId: string,
    identite: IdentiteApple,
    codeAutorisation: string,
    revocateur: RevocateurApple,
  ): Promise<void> {
    const relie = await this.prisma.identiteExterne.findFirst({
      where: { fournisseur: 'APPLE', sujet: identite.sujet, utilisateurId },
      select: { id: true },
    });
    if (!relie) {
      throw new ErreurApi(403, 'IDENTITE_APPLE_AUTRE', 'Ce compte Apple n’est pas relié au tien.');
    }
    await revocateur.revoquer(identite.clientId, codeAutorisation, identite.sujet);
    await this.prisma.identiteExterne.delete({ where: { id: relie.id } });
  }

  /**
   * Rotation : le jeton présenté est révoqué et remplacé par un neuf de la même famille.
   * Un jeton déjà révoqué qui revient signale un vol : toute la famille est révoquée.
   */
  async rafraichir(jeton: string): Promise<JetonsSession> {
    const maintenant = new Date();
    const resultat = await this.prisma.$transaction(async (tx) => {
      const ligne = await tx.jetonRafraichissement.findUnique({
        where: { empreinte: empreinte(jeton) },
        select: {
          id: true,
          familleId: true,
          expireLe: true,
          revoqueLe: true,
          utilisateur: { select: { id: true, supprimeLe: true } },
        },
      });
      if (!ligne) return { statut: 'inconnu' as const };
      if (ligne.revoqueLe) return { statut: 'reutilise' as const, familleId: ligne.familleId };
      if (ligne.expireLe <= maintenant || ligne.utilisateur.supprimeLe) {
        return { statut: 'expire' as const };
      }
      // Réclamation atomique : de deux renouvellements simultanés, un seul passe.
      const { count } = await tx.jetonRafraichissement.updateMany({
        where: { id: ligne.id, revoqueLe: null },
        data: { revoqueLe: maintenant },
      });
      if (count === 0) return { statut: 'reutilise' as const, familleId: ligne.familleId };
      return {
        statut: 'ok' as const,
        jetons: await this.emettre(ligne.utilisateur.id, ligne.familleId, tx),
      };
    });

    if (resultat.statut === 'ok') return resultat.jetons;
    if (resultat.statut === 'reutilise') await this.revoquerFamille(resultat.familleId);
    throw sessionInvalide();
  }

  /**
   * Révoque la session du jeton (toute sa famille). Ne dit rien si le jeton est inconnu.
   * `jetonAppareil` (T11.0) retire aussi ce téléphone des notifications du compte de la session,
   * et de lui seul, si la session était encore ouverte ; jeton de session inconnu ou déjà révoqué :
   * le téléphone reste enregistré (un vieux jeton volé ne suffit pas à le désinscrire).
   */
  async deconnecter(jeton: string, jetonAppareil?: string): Promise<void> {
    const ligne = await this.prisma.jetonRafraichissement.findUnique({
      where: { empreinte: empreinte(jeton) },
      select: { familleId: true, utilisateurId: true, revoqueLe: true },
    });
    if (!ligne) return;
    await this.revoquerFamille(ligne.familleId);
    if (jetonAppareil && !ligne.revoqueLe) {
      await this.prisma.appareilNotification.deleteMany({
        where: { jeton: jetonAppareil, utilisateurId: ligne.utilisateurId },
      });
    }
  }

  async moi(utilisateurId: string): Promise<UtilisateurConnecte> {
    const utilisateur = await this.prisma.utilisateur.findFirst({
      where: { id: utilisateurId, supprimeLe: null },
      select: {
        id: true,
        email: true,
        pseudo: true,
        prenom: true,
        bio: true,
        centresInteret: true,
        profilCreeLe: true,
        conditionsVersion: true,
      },
    });
    if (!utilisateur?.email) throw sessionInvalide();
    return {
      id: utilisateur.id,
      email: utilisateur.email,
      pseudo: utilisateur.pseudo,
      prenom: utilisateur.prenom,
      bio: utilisateur.bio,
      centresInteret: centresConnus(utilisateur.centresInteret),
      ...(await compterVoyages(this.prisma, utilisateur.id)),
      profilCree: utilisateur.profilCreeLe !== null,
      conditionsAcceptees: utilisateur.conditionsVersion === CONDITIONS_UTILISATION.version,
    };
  }

  private async revoquerFamille(familleId: string): Promise<void> {
    await this.prisma.jetonRafraichissement.updateMany({
      where: { familleId, revoqueLe: null },
      data: { revoqueLe: new Date() },
    });
  }

  private async emettre(
    utilisateurId: string,
    familleId: string,
    client: Prisma.TransactionClient | PrismaClient = this.prisma,
  ): Promise<JetonsSession> {
    const jetonRafraichissement = nouveauJetonRafraichissement();
    await client.jetonRafraichissement.create({
      data: {
        utilisateurId,
        familleId,
        empreinte: empreinte(jetonRafraichissement),
        expireLe: new Date(Date.now() + DUREE_RAFRAICHISSEMENT_MS),
      },
      select: { id: true },
    });
    return {
      jetonAcces: await this.jetonsAcces.signer(utilisateurId),
      jetonRafraichissement,
      expireDans: DUREE_ACCES_S,
    };
  }
}
