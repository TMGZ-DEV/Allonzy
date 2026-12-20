import {
  ELEMENTS_LISTE_MAX,
  type ElementListe,
  type ListeCommune,
  type schemaAjoutElement,
  type schemaCocheElement,
} from '@allonzy/shared';
import type { z } from 'zod';

import { Prisma, type PrismaClient } from '../base';
import { ErreurApi } from '../erreurs';

/** Corps de POST /groupes/:groupeId/liste/elements après validation. */
type AjoutValide = z.output<typeof schemaAjoutElement>;
/** Corps de PATCH /groupes/:groupeId/liste/elements/:elementId après validation. */
type CocheValide = z.output<typeof schemaCocheElement>;

/** Rappels après une modification, pour prévenir les autres membres en temps réel. */
export interface EvenementsListes {
  surListeModifiee?: (groupeId: string) => void;
}

/** Champs lus pour un élément : de qui l'a coché, seulement son identifiant et son pseudo. */
const SELECTION_ELEMENT = {
  id: true,
  libelle: true,
  creeLe: true,
  fait: true,
  faitPar: { select: { id: true, pseudo: true } },
} as const;

function versElement(e: {
  id: string;
  libelle: string;
  creeLe: Date;
  fait: boolean;
  faitPar: { id: string; pseudo: string } | null;
}): ElementListe {
  return {
    ...e,
    creeLe: e.creeLe.toISOString(),
    faitPar: e.faitPar ? { utilisateurId: e.faitPar.id, pseudo: e.faitPar.pseudo } : null,
  };
}

/** Liste commune d'un groupe (T06.3) et ses éléments (T06.1, T06.2, T06.5). L'appartenance au groupe est vérifiée par la route. */
export class ServiceListes {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly evenements: EvenementsListes = {},
  ) {}

  /**
   * La liste commune du groupe, créée au premier besoin : tout groupe en a une, quelle que soit
   * la façon dont il a été créé (application, démo, groupes antérieurs à T06.3). Deux premiers
   * accès simultanés obtiennent la même liste : l'upsert devient d'ordinaire un
   * `INSERT … ON CONFLICT`, et un conflit d'unicité restant est résolu en relisant la liste.
   */
  private async assurer(groupeId: string) {
    const selection = { id: true, groupeId: true, creeLe: true } as const;
    try {
      return await this.prisma.listeCommune.upsert({
        where: { groupeId },
        create: { groupeId },
        update: {},
        select: selection,
      });
    } catch (err) {
      if (!(err instanceof Prisma.PrismaClientKnownRequestError) || err.code !== 'P2002') {
        throw err;
      }
      return this.prisma.listeCommune.findUniqueOrThrow({ where: { groupeId }, select: selection });
    }
  }

  /**
   * La liste commune du groupe et ses éléments : à faire d'abord, cochés en bas (T06.5), chacun
   * du plus ancien au plus récent (ordre de `ordonnerElements`).
   */
  async commune(groupeId: string): Promise<ListeCommune> {
    const liste = await this.assurer(groupeId);
    const elements = await this.prisma.elementListe.findMany({
      where: { listeId: liste.id },
      orderBy: [{ fait: 'asc' }, { creeLe: 'asc' }, { id: 'asc' }],
      select: SELECTION_ELEMENT,
    });
    return { ...liste, creeLe: liste.creeLe.toISOString(), elements: elements.map(versElement) };
  }

  /** Ajoute un élément à la liste commune du groupe ; 409 si elle est pleine. */
  async ajouter(groupeId: string, { libelle }: AjoutValide): Promise<ElementListe> {
    const liste = await this.assurer(groupeId);
    // Verrou sur la ligne de la liste : deux ajouts simultanés comptent l'un après l'autre,
    // la borne ne peut pas être dépassée.
    const element = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT 1 FROM "ListeCommune" WHERE "id" = ${liste.id}::uuid FOR UPDATE`;
      const nombre = await tx.elementListe.count({ where: { listeId: liste.id } });
      if (nombre >= ELEMENTS_LISTE_MAX) {
        throw new ErreurApi(
          409,
          'LISTE_PLEINE',
          `La liste compte déjà ${String(ELEMENTS_LISTE_MAX)} éléments.`,
        );
      }
      return tx.elementListe.create({
        data: { listeId: liste.id, libelle },
        select: SELECTION_ELEMENT,
      });
    });
    this.evenements.surListeModifiee?.(groupeId);
    return versElement(element);
  }

  /**
   * Retire un élément de la liste commune du groupe (T06.2) ; 404 s'il n'y est pas (élément
   * d'un autre groupe, ou déjà retiré). Le filtre sur le groupe empêche de viser une autre liste.
   */
  async retirer(groupeId: string, elementId: string): Promise<void> {
    const { count } = await this.prisma.elementListe.deleteMany({
      where: { id: elementId, liste: { groupeId } },
    });
    if (count === 0) {
      throw new ErreurApi(404, 'ELEMENT_INTROUVABLE', 'Cet élément n’est plus dans la liste.');
    }
    this.evenements.surListeModifiee?.(groupeId);
  }

  /**
   * Coche ou décoche un élément de la liste commune du groupe (T06.5) : coché, il porte le membre
   * qui l'a coché ; décoché, plus personne. Déjà dans l'état demandé (appui d'un membre qui n'avait
   * pas encore vu le changement) : rien ne change, le premier qui a coché le reste. 404 s'il n'est
   * pas dans cette liste.
   */
  async cocher(
    groupeId: string,
    elementId: string,
    utilisateurId: string,
    { fait }: CocheValide,
  ): Promise<ElementListe> {
    const { count } = await this.prisma.elementListe.updateMany({
      where: { id: elementId, liste: { groupeId }, fait: !fait },
      data: { fait, faitParId: fait ? utilisateurId : null },
    });
    // Relu avec le même filtre : retiré entre-temps, il donne aussi 404.
    const element = await this.prisma.elementListe.findFirst({
      where: { id: elementId, liste: { groupeId } },
      select: SELECTION_ELEMENT,
    });
    if (!element) {
      throw new ErreurApi(404, 'ELEMENT_INTROUVABLE', 'Cet élément n’est plus dans la liste.');
    }
    if (count > 0) this.evenements.surListeModifiee?.(groupeId);
    return versElement(element);
  }
}
