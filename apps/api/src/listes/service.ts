import type { ListeCommune } from '@allonzy/shared';

import type { PrismaClient } from '../base';

/** Liste commune d'un groupe (T06.3). L'appartenance au groupe est vérifiée par la route. */
export class ServiceListes {
  constructor(private readonly prisma: PrismaClient) {}

  /**
   * La liste commune du groupe, créée à sa première lecture : tout groupe en a une, quelle que soit
   * la façon dont il a été créé (application, démo, groupes antérieurs à T06.3). L'upsert sur la
   * clé unique `groupeId` devient un `INSERT … ON CONFLICT` : deux premières lectures simultanées
   * renvoient la même liste.
   */
  async commune(groupeId: string): Promise<ListeCommune> {
    const liste = await this.prisma.listeCommune.upsert({
      where: { groupeId },
      create: { groupeId },
      update: {},
      select: { id: true, groupeId: true, creeLe: true },
    });
    return { ...liste, creeLe: liste.creeLe.toISOString() };
  }
}
