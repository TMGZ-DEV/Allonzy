import {
  ELEMENTS_LISTE_MAX,
  type ElementListe,
  type ListeCommune,
  type schemaAjoutElement,
} from '@allonzy/shared';
import type { z } from 'zod';

import { Prisma, type PrismaClient } from '../base';
import { ErreurApi } from '../erreurs';

/** Corps de POST /groupes/:groupeId/liste/elements après validation. */
type AjoutValide = z.output<typeof schemaAjoutElement>;

/** Rappels après une modification, pour prévenir les autres membres en temps réel. */
export interface EvenementsListes {
  surListeModifiee?: (groupeId: string) => void;
}

const SELECTION_ELEMENT = { id: true, libelle: true, creeLe: true } as const;

function versElement(e: { id: string; libelle: string; creeLe: Date }): ElementListe {
  return { ...e, creeLe: e.creeLe.toISOString() };
}

/** Liste commune d'un groupe (T06.3) et ses éléments (T06.1, T06.2). L'appartenance au groupe est vérifiée par la route. */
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

  /** La liste commune du groupe et ses éléments, du plus ancien au plus récent. */
  async commune(groupeId: string): Promise<ListeCommune> {
    const liste = await this.assurer(groupeId);
    const elements = await this.prisma.elementListe.findMany({
      where: { listeId: liste.id },
      orderBy: [{ creeLe: 'asc' }, { id: 'asc' }],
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
}
