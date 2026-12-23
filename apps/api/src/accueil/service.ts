import type { AccueilGroupe, VuGroupe } from '@allonzy/shared';

import type { PrismaClient } from '../base';

export interface OptionsAccueil {
  /** Prévient les membres connectés que le mot du groupe a changé (salon Socket.IO). */
  surMotModifie?: (groupeId: string) => void;
}

/**
 * Accueil d'un groupe : son mot, les messages non lus et les nouvelles photos de chaque membre.
 * L'adhésion est vérifiée par la route (`exigerMembre`) : groupe et membre viennent d'elle.
 */
export class ServiceAccueil {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly options: OptionsAccueil = {},
  ) {}

  async lire(membreId: string, utilisateurId: string): Promise<AccueilGroupe> {
    const membre = await this.prisma.membre.findUniqueOrThrow({
      where: { id: membreId },
      select: {
        groupeId: true,
        messagesVusLe: true,
        photosVuesLe: true,
        groupe: { select: { mot: true } },
      },
    });
    const { groupeId } = membre;
    // Ses propres messages et photos ne sont jamais « nouveaux ».
    const desAutres = { groupeId, auteurId: { not: utilisateurId } };
    const [messagesNonLus, photos, nouvellesPhotos] = await Promise.all([
      this.prisma.message.count({
        where: { ...desAutres, creeLe: { gt: membre.messagesVusLe } },
      }),
      this.prisma.photo.count({ where: { groupeId } }),
      this.prisma.photo.count({ where: { ...desAutres, creeLe: { gt: membre.photosVuesLe } } }),
    ]);
    return { mot: membre.groupe.mot, messagesNonLus, photos, nouvellesPhotos };
  }

  /** L'heure est celle du serveur : une horloge de téléphone décalée ne fausse pas les compteurs. */
  async marquerVu(membreId: string, quoi: VuGroupe['quoi']): Promise<void> {
    const maintenant = new Date();
    await this.prisma.membre.update({
      where: { id: membreId },
      data: quoi === 'messages' ? { messagesVusLe: maintenant } : { photosVuesLe: maintenant },
      select: { id: true },
    });
  }

  /** Mot vide : retour au mot par défaut de l'app. */
  async changerMot(groupeId: string, mot: string): Promise<void> {
    await this.prisma.groupe.update({
      where: { id: groupeId },
      data: { mot: mot === '' ? null : mot },
      select: { id: true },
    });
    this.options.surMotModifie?.(groupeId);
  }
}
