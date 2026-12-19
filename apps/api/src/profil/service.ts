import { clePseudo, type Profil, type schemaCreationProfil } from '@allonzy/shared';
import type { z } from 'zod';

import { Prisma, type PrismaClient } from '../base';
import { ErreurApi } from '../erreurs';

/** Corps de POST ou PUT /profil après validation (prénom et bio vides ramenés à null). */
type ProfilValide = z.output<typeof schemaCreationProfil>;

const sessionInvalide = () =>
  new ErreurApi(401, 'SESSION_INVALIDE', 'Session expirée, reconnecte-toi.');

export class ServiceProfil {
  constructor(private readonly prisma: PrismaClient) {}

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
