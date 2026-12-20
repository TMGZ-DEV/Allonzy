import type { Activite, ListeActivites, schemaCreationActivite } from '@allonzy/shared';
import type { z } from 'zod';

import type { PrismaClient } from '../base';

/** Corps de POST /groupes/:groupeId/activites après validation. */
type ActiviteValide = z.output<typeof schemaCreationActivite>;

/** Champs lus pour renvoyer une activité : de l'auteur, seulement l'identifiant et le pseudo. */
const SELECTION = {
  id: true,
  titre: true,
  date: true,
  heure: true,
  lieu: true,
  description: true,
  creeLe: true,
  auteur: { select: { id: true, pseudo: true } },
} as const;

interface ActiviteLue {
  id: string;
  titre: string;
  date: Date;
  heure: string;
  lieu: string | null;
  description: string | null;
  creeLe: Date;
  auteur: { id: string; pseudo: string };
}

function versActivite(a: ActiviteLue): Activite {
  return {
    id: a.id,
    titre: a.titre,
    // Colonne `date` lue à minuit UTC : le jour AAAA-MM-JJ est celui enregistré.
    date: a.date.toISOString().slice(0, 10),
    heure: a.heure,
    lieu: a.lieu,
    description: a.description,
    auteur: { utilisateurId: a.auteur.id, pseudo: a.auteur.pseudo },
    creeLe: a.creeLe.toISOString(),
  };
}

/** Calendrier commun d'un groupe (T08.1). L'appartenance au groupe est vérifiée par la route. */
export class ServiceCalendrier {
  constructor(private readonly prisma: PrismaClient) {}

  async creer(
    groupeId: string,
    auteurId: string,
    { titre, date, heure, lieu, description }: ActiviteValide,
  ): Promise<Activite> {
    const activite = await this.prisma.activiteCalendrier.create({
      data: {
        groupeId,
        auteurId,
        titre,
        date: new Date(`${date}T00:00:00Z`),
        heure,
        lieu,
        description,
      },
      select: SELECTION,
    });
    return versActivite(activite);
  }

  /** Toutes les activités du groupe, dans l'ordre chronologique. */
  async lister(groupeId: string): Promise<ListeActivites> {
    // shortcut: sans pagination, un voyage compte quelques dizaines d'activités.
    const activites = await this.prisma.activiteCalendrier.findMany({
      where: { groupeId },
      orderBy: [{ date: 'asc' }, { heure: 'asc' }, { creeLe: 'asc' }, { id: 'asc' }],
      select: SELECTION,
    });
    return { activites: activites.map(versActivite) };
  }
}
