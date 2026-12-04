import { clePseudo, type Profil, type schemaCreationProfil } from '@allonzy/shared';
import type { z } from 'zod';

import { Prisma, type PrismaClient } from '../base';
import { ErreurApi } from '../erreurs';

/** Corps de POST /profil après validation (prénom et bio vides ramenés à null). */
type ProfilValide = z.output<typeof schemaCreationProfil>;

export class ServiceProfil {
  constructor(private readonly prisma: PrismaClient) {}

  /**
   * Remplace le pseudo provisoire de l'inscription par le profil choisi, une seule fois
   * (la modification relève de T01.6). Le filtre `profilCreeLe: null` rend l'opération atomique.
   */
  async creer(utilisateurId: string, { pseudo, prenom, bio }: ProfilValide): Promise<Profil> {
    try {
      const { count } = await this.prisma.utilisateur.updateMany({
        where: { id: utilisateurId, supprimeLe: null, profilCreeLe: null },
        data: { pseudo, pseudoCle: clePseudo(pseudo), prenom, bio, profilCreeLe: new Date() },
      });
      if (count === 1) return { pseudo, prenom, bio };
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        throw new ErreurApi(409, 'PSEUDO_PRIS', 'Ce pseudo est déjà pris, choisis-en un autre.');
      }
      throw err;
    }
    const existant = await this.prisma.utilisateur.findFirst({
      where: { id: utilisateurId, supprimeLe: null },
      select: { id: true },
    });
    if (!existant) throw new ErreurApi(401, 'SESSION_INVALIDE', 'Session expirée, reconnecte-toi.');
    throw new ErreurApi(409, 'PROFIL_DEJA_CREE', 'Ton profil existe déjà.');
  }
}
