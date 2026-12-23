import type { Activite, ListeActivites, schemaCreationActivite } from '@allonzy/shared';
import type { z } from 'zod';

import type { PrismaClient } from '../base';
import { versColonnes, versPosition } from '../carte/position';
import type { Lecteur } from '../depenses/service';
import { ErreurApi } from '../erreurs';

/** Corps de POST /groupes/:groupeId/activites (et du PUT de modification) après validation. */
type ActiviteValide = z.output<typeof schemaCreationActivite>;

/** Champs lus pour renvoyer une activité : de l'auteur, seulement l'identifiant et le pseudo. */
const SELECTION = {
  id: true,
  titre: true,
  date: true,
  heure: true,
  lieu: true,
  latitude: true,
  longitude: true,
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
  latitude: number | null;
  longitude: number | null;
  description: string | null;
  creeLe: Date;
  auteur: { id: string; pseudo: string };
}

/** Seul l'auteur de l'activité ou l'administrateur du groupe peut la retirer (T08.2) ou la modifier (T08.3). */
function peutGerer(auteurId: string, lecteur: Lecteur): boolean {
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
    position: versPosition(a),
    description: a.description,
    auteur: { utilisateurId: a.auteur.id, pseudo: a.auteur.pseudo },
    creeLe: a.creeLe.toISOString(),
    peutSupprimer: peutGerer(a.auteur.id, lecteur),
    peutModifier: peutGerer(a.auteur.id, lecteur),
  };
}

/** Calendrier commun d'un groupe (T08.1, T08.2, T08.3). L'appartenance au groupe est vérifiée par la route. */
export class ServiceCalendrier {
  constructor(private readonly prisma: PrismaClient) {}

  async creer(
    groupeId: string,
    lecteur: Lecteur,
    { titre, date, heure, lieu, position, description }: ActiviteValide,
  ): Promise<Activite> {
    const activite = await this.prisma.activiteCalendrier.create({
      data: {
        groupeId,
        auteurId: lecteur.utilisateurId,
        titre,
        date: new Date(`${date}T00:00:00Z`),
        heure,
        lieu,
        ...versColonnes(position),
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

  /**
   * Remplace titre, jour, heure, lieu (avec son point) et description (T08.3) ; l'auteur et la date de création
   * restent. 404 si l'activité n'est pas dans le groupe, 403 si le lecteur ne peut pas la modifier.
   */
  async modifier(
    groupeId: string,
    activiteId: string,
    lecteur: Lecteur,
    { titre, date, heure, lieu, position, description }: ActiviteValide,
  ): Promise<Activite> {
    const auteurId = await this.auteur(groupeId, activiteId);
    if (!peutGerer(auteurId, lecteur)) {
      throw new ErreurApi(
        403,
        'ACTIVITE_NON_MODIFIABLE',
        'Seul l’auteur de l’activité ou l’administrateur peut la modifier.',
      );
    }
    // updateMany filtré par le groupe (et l'auteur, hors administrateur) : une activité retirée
    // entre-temps donne 404, pas 500, et le droit vérifié plus haut tient au moment de l'écriture.
    const { count } = await this.prisma.activiteCalendrier.updateMany({
      where: {
        id: activiteId,
        groupeId,
        ...(lecteur.admin ? {} : { auteurId: lecteur.utilisateurId }),
      },
      data: {
        titre,
        date: new Date(`${date}T00:00:00Z`),
        heure,
        lieu,
        ...versColonnes(position),
        description,
      },
    });
    const modifiee =
      count === 0
        ? null
        : await this.prisma.activiteCalendrier.findFirst({
            where: { id: activiteId, groupeId },
            select: SELECTION,
          });
    if (!modifiee) throw introuvable();
    return versActivite(modifiee, lecteur);
  }

  /** 404 si l'activité n'est pas dans le groupe, 403 si le lecteur ne peut pas la retirer. */
  async supprimer(groupeId: string, activiteId: string, lecteur: Lecteur): Promise<void> {
    if (!peutGerer(await this.auteur(groupeId, activiteId), lecteur)) {
      throw new ErreurApi(
        403,
        'ACTIVITE_NON_SUPPRIMABLE',
        'Seul l’auteur de l’activité ou l’administrateur peut la retirer.',
      );
    }
    // deleteMany : un retrait simultané ne lève pas d'erreur, le résultat est le même.
    await this.prisma.activiteCalendrier.deleteMany({ where: { id: activiteId, groupeId } });
  }

  /** Auteur d'une activité du groupe ; 404 si elle n'y est pas. */
  private async auteur(groupeId: string, activiteId: string): Promise<string> {
    const existante = await this.prisma.activiteCalendrier.findFirst({
      where: { id: activiteId, groupeId },
      select: { auteurId: true },
    });
    if (!existante) throw introuvable();
    return existante.auteurId;
  }
}

function introuvable(): ErreurApi {
  return new ErreurApi(404, 'ACTIVITE_INTROUVABLE', 'Cette activité n’est plus au calendrier.');
}
