import {
  clePseudo,
  PSEUDO_ANCIEN_MEMBRE,
  type Profil,
  type schemaCreationProfil,
} from '@allonzy/shared';
import type { z } from 'zod';

import { Prisma, type PrismaClient, RoleMembre } from '../base';
import { ErreurApi } from '../erreurs';

/** Corps de POST ou PUT /profil après validation (prénom et bio vides ramenés à null). */
type ProfilValide = z.output<typeof schemaCreationProfil>;

const sessionInvalide = () =>
  new ErreurApi(401, 'SESSION_INVALIDE', 'Session expirée, reconnecte-toi.');

export interface OptionsProfil {
  /**
   * Appelé après la suppression du compte, avec les groupes quittés (y compris ceux supprimés) :
   * retire l'utilisateur des salons temps réel et ferme ses connexions. Une erreur est ignorée.
   */
  surCompteSupprime?: (utilisateurId: string, groupeIds: string[]) => void;
}

export class ServiceProfil {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly options: OptionsProfil = {},
  ) {}

  /** Profil de l'utilisateur connecté (compte non supprimé). */
  async lire(utilisateurId: string): Promise<Profil> {
    const profil = await this.prisma.utilisateur.findFirst({
      where: { id: utilisateurId, supprimeLe: null },
      select: { pseudo: true, prenom: true, bio: true },
    });
    if (!profil) throw sessionInvalide();
    return profil;
  }

  /**
   * Remplace le pseudo provisoire de l'inscription par le profil choisi, une seule fois
   * (la modification passe par `modifier`). Le filtre `profilCreeLe: null` rend l'opération atomique.
   */
  async creer(utilisateurId: string, profil: ProfilValide): Promise<Profil> {
    const count = await this.ecrire(utilisateurId, profil, null);
    if (count === 1) return profil;
    await this.lire(utilisateurId);
    throw new ErreurApi(409, 'PROFIL_DEJA_CREE', 'Ton profil existe déjà.');
  }

  /**
   * Modifie le profil déjà créé (T01.6). Les autres membres le voient à leur prochain
   * affichage : les listes de membres lisent le pseudo en base à chaque requête.
   */
  async modifier(utilisateurId: string, profil: ProfilValide): Promise<Profil> {
    const count = await this.ecrire(utilisateurId, profil, { not: null });
    if (count === 1) return profil;
    await this.lire(utilisateurId);
    throw new ErreurApi(409, 'PROFIL_NON_CREE', 'Crée d’abord ton profil.');
  }

  /**
   * Supprime le compte de l'utilisateur connecté (T01.2), en une transaction :
   * - dans chaque groupe actif, un administrateur cède son rôle au membre actif le plus ancien
   *   (T02.7) ; un groupe sans autre membre actif est supprimé avec ses données ;
   * - l'utilisateur quitte tous ses groupes par retrait logique (`partiLe`, comme T02.3) :
   *   ses dépenses et ses messages restent, sous le pseudo « Ancien membre » ;
   * - e-mail, mot de passe, prénom, bio, photo et comptes Google ou Apple sont effacés ;
   *   les sessions sont fermées (jetons révoqués, jetons d'accès refusés par `supprimeLe`).
   * La ligne de l'utilisateur est gardée : dépenses, parts et messages la référencent.
   */
  async supprimer(utilisateurId: string): Promise<void> {
    const maintenant = new Date();
    const groupeIds = await this.prisma.$transaction(async (tx) => {
      // Écrit en premier : verrouille la ligne, une suppression simultanée attend puis échoue.
      const { count } = await tx.utilisateur.updateMany({
        where: { id: utilisateurId, supprimeLe: null },
        data: {
          email: null,
          emailVerifieLe: null,
          motDePasseHash: null,
          pseudo: PSEUDO_ANCIEN_MEMBRE,
          // Clé unique propre au compte, hors des pseudos permis (« ~ » y est interdit).
          pseudoCle: `~${utilisateurId.replaceAll('-', '')}`,
          prenom: null,
          bio: null,
          photoCle: null,
          supprimeLe: maintenant,
          sessionsDepuis: maintenant,
        },
      });
      if (count === 0) throw sessionInvalide();

      const adhesions = await tx.membre.findMany({
        where: { utilisateurId, partiLe: null },
        select: { groupeId: true, role: true },
      });
      // Successeurs choisis avant le départ ; promus après, car un groupe n'a qu'un
      // administrateur actif (index « Membre_un_admin_actif »).
      const promotions: string[] = [];
      for (const { groupeId, role } of adhesions) {
        const successeur = await tx.membre.findFirst({
          where: {
            groupeId,
            utilisateurId: { not: utilisateurId },
            partiLe: null,
            utilisateur: { supprimeLe: null },
          },
          orderBy: [{ rejointLe: 'asc' }, { id: 'asc' }],
          select: { id: true },
        });
        if (!successeur) await tx.groupe.delete({ where: { id: groupeId } });
        else if (role === RoleMembre.ADMIN) promotions.push(successeur.id);
      }
      await tx.membre.updateMany({
        where: { utilisateurId, partiLe: null },
        data: { partiLe: maintenant, role: RoleMembre.MEMBRE },
      });
      await tx.membre.updateMany({
        where: { id: { in: promotions } },
        data: { role: RoleMembre.ADMIN },
      });
      await tx.identiteExterne.deleteMany({ where: { utilisateurId } });
      await tx.jetonEmail.deleteMany({ where: { utilisateurId } });
      await tx.jetonRafraichissement.updateMany({
        where: { utilisateurId, revoqueLe: null },
        data: { revoqueLe: maintenant },
      });
      return adhesions.map((a) => a.groupeId);
    });
    try {
      this.options.surCompteSupprime?.(utilisateurId, groupeIds);
    } catch {
      // Le compte est supprimé : l'accès est déjà coupé par le contrôle de chaque requête.
    }
  }

  /** Écrit le profil si `profilCreeLe` correspond au filtre ; rend le nombre de lignes modifiées. */
  private async ecrire(
    utilisateurId: string,
    { pseudo, prenom, bio }: ProfilValide,
    profilCreeLe: null | { not: null },
  ): Promise<number> {
    try {
      const { count } = await this.prisma.utilisateur.updateMany({
        where: { id: utilisateurId, supprimeLe: null, profilCreeLe },
        data: {
          pseudo,
          pseudoCle: clePseudo(pseudo),
          prenom,
          bio,
          ...(profilCreeLe === null ? { profilCreeLe: new Date() } : {}),
        },
      });
      return count;
    } catch (err) {
      // Pseudo unique sans tenir compte des majuscules (contrainte sur `pseudoCle`).
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        throw new ErreurApi(409, 'PSEUDO_PRIS', 'Ce pseudo est déjà pris, choisis-en un autre.');
      }
      throw err;
    }
  }
}
