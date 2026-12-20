import type { Activite, ListeActivites, schemaCreationActivite } from '@allonzy/shared';
import type { z } from 'zod';

import type { PrismaClient } from '../base';
import type { Lecteur } from '../depenses/service';
import { ErreurApi } from '../erreurs';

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

/** Seul l'auteur de l'activité ou l'administrateur du groupe peut la retirer (T08.2). */
function peutSupprimer(auteurId: string, lecteur: Lecteur): boolean {
  return lecteur.admin || auteurId === lecteur.utilisateurId;
}

function versActivite(a: ActiviteLue, lecteur: Lecteur): Activite {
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
    peutSupprimer: peutSupprimer(a.auteur.id, lecteur),
  };
}

/** Calendrier commun d'un groupe (T08.1, T08.2). L'appartenance au groupe est vérifiée par la route. */
export class ServiceCalendrier {
  constructor(private readonly prisma: PrismaClient) {}

  async creer(
    groupeId: string,
    lecteur: Lecteur,
    { titre, date, heure, lieu, description }: ActiviteValide,
  ): Promise<Activite> {
    const activite = await this.prisma.activiteCalendrier.create({
      data: {
        groupeId,
        auteurId: lecteur.utilisateurId,
        titre,
        date: new Date(`${date}T00:00:00Z`),
        heure,
        lieu,
        description,
      },
      select: SELECTION,
    });
    return versActivite(activite, lecteur);
  }

  /** Toutes les activités du groupe, dans l'ordre chronologique. */
  async lister(groupeId: string, lecteur: Lecteur): Promise<ListeActivites> {
    // shortcut: sans pagination, un voyage compte quelques dizaines d'activités.
    const activites = await this.prisma.activiteCalendrier.findMany({
      where: { groupeId },
      orderBy: [{ date: 'asc' }, { heure: 'asc' }, { creeLe: 'asc' }, { id: 'asc' }],
      select: SELECTION,
    });
    return { activites: activites.map((a) => versActivite(a, lecteur)) };
  }

  /** 404 si l'activité n'est pas dans le groupe, 403 si le lecteur ne peut pas la retirer. */
  async supprimer(groupeId: string, activiteId: string, lecteur: Lecteur): Promise<void> {
    const existante = await this.prisma.activiteCalendrier.findFirst({
      where: { id: activiteId, groupeId },
      select: { auteurId: true },
    });
    if (!existante) {
      throw new ErreurApi(404, 'ACTIVITE_INTROUVABLE', 'Cette activité n’est plus au calendrier.');
    }
    if (!peutSupprimer(existante.auteurId, lecteur)) {
      throw new ErreurApi(
        403,
        'ACTIVITE_NON_SUPPRIMABLE',
        'Seul l’auteur de l’activité ou l’administrateur peut la retirer.',
      );
    }
    // deleteMany : un retrait simultané ne lève pas d'erreur, le résultat est le même.
    await this.prisma.activiteCalendrier.deleteMany({ where: { id: activiteId, groupeId } });
  }
}
