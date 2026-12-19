import type { Groupe, schemaCreationGroupe } from '@allonzy/shared';
import type { z } from 'zod';

import { type PrismaClient, RoleMembre } from '../base';
import { ErreurApi } from '../erreurs';

/** Corps de POST /groupes après validation (ville vide ramenée à null, devise par défaut posée). */
type GroupeValide = z.output<typeof schemaCreationGroupe>;

/** Jour AAAA-MM-JJ d'une colonne `@db.Date` (lue par Prisma à minuit UTC). */
function jour(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export class ServiceGroupes {
  constructor(private readonly prisma: PrismaClient) {}

  /** Crée le groupe et en fait de son créateur l'administrateur, dans une seule écriture. */
  async creer(utilisateurId: string, groupe: GroupeValide): Promise<Groupe> {
    const compte = await this.prisma.utilisateur.findFirst({
      where: { id: utilisateurId, supprimeLe: null },
      select: { profilCreeLe: true },
    });
    if (!compte) throw new ErreurApi(401, 'SESSION_INVALIDE', 'Session expirée, reconnecte-toi.');
    if (!compte.profilCreeLe) {
      throw new ErreurApi(403, 'PROFIL_REQUIS', 'Crée ton profil avant de créer un groupe.');
    }

    const cree = await this.prisma.groupe.create({
      data: {
        nom: groupe.nom,
        paysCode: groupe.paysCode,
        ville: groupe.ville,
        // Minuit UTC : la colonne `date` garde le jour tel quel, sans décalage de fuseau.
        dateDebut: new Date(`${groupe.dateDebut}T00:00:00Z`),
        dateFin: new Date(`${groupe.dateFin}T00:00:00Z`),
        devise: groupe.devise,
        membres: { create: { utilisateurId, role: RoleMembre.ADMIN } },
      },
      select: {
        id: true,
        nom: true,
        paysCode: true,
        ville: true,
        dateDebut: true,
        dateFin: true,
        devise: true,
      },
    });
    return {
      ...cree,
      dateDebut: jour(cree.dateDebut),
      dateFin: jour(cree.dateFin),
      role: RoleMembre.ADMIN,
    };
  }
}
