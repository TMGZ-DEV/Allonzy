import {
  ELEMENTS_LISTE_MAX,
  type ElementListe,
  type ListeCommune,
  type schemaAjoutElement,
} from '@allonzy/shared';
import type { z } from 'zod';

import type { PrismaClient } from '../base';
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

/** Liste commune d'un groupe (T06.3) et ses éléments (T06.1). L'appartenance au groupe est vérifiée par la route. */
export class ServiceListes {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly evenements: EvenementsListes = {},
  ) {}

  /**
   * Identifiant de la liste commune du groupe, créée au premier besoin : tout groupe en a une,
   * quelle que soit la façon dont il a été créé (application, démo, groupes antérieurs à T06.3).
   * L'upsert sur la clé unique `groupeId` devient un `INSERT … ON CONFLICT` : deux premiers
   * accès simultanés obtiennent la même liste.
   */
  private assurer(groupeId: string) {
    return this.prisma.listeCommune.upsert({
      where: { groupeId },
      create: { groupeId },
      update: {},
      select: { id: true, groupeId: true, creeLe: true },
    });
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
    // shortcut: compter puis créer n'est pas atomique ; deux ajouts simultanés peuvent dépasser
    // la borne d'un élément, sans conséquence (elle ne sert qu'à borner la réponse).
    const nombre = await this.prisma.elementListe.count({ where: { listeId: liste.id } });
    if (nombre >= ELEMENTS_LISTE_MAX) {
      throw new ErreurApi(
        409,
        'LISTE_PLEINE',
        `La liste compte déjà ${String(ELEMENTS_LISTE_MAX)} éléments.`,
      );
    }
    const element = await this.prisma.elementListe.create({
      data: { listeId: liste.id, libelle },
      select: SELECTION_ELEMENT,
    });
    this.evenements.surListeModifiee?.(groupeId);
    return versElement(element);
  }
}
