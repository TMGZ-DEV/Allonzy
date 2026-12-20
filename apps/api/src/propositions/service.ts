import type { ListePropositions, Proposition, schemaCreationProposition } from '@allonzy/shared';
import type { z } from 'zod';

import type { PrismaClient } from '../base';

/** Corps de POST /groupes/:groupeId/propositions après validation. */
type PropositionValide = z.output<typeof schemaCreationProposition>;

/** Champs lus pour renvoyer une proposition : de l'auteur, seulement l'identifiant et le pseudo. */
const SELECTION = {
  id: true,
  titre: true,
  description: true,
  lieu: true,
  creeLe: true,
  auteur: { select: { id: true, pseudo: true } },
} as const;

interface PropositionLue {
  id: string;
  titre: string;
  description: string | null;
  lieu: string | null;
  creeLe: Date;
  auteur: { id: string; pseudo: string };
}

function versProposition(p: PropositionLue): Proposition {
  return {
    id: p.id,
    titre: p.titre,
    description: p.description,
    lieu: p.lieu,
    auteur: { utilisateurId: p.auteur.id, pseudo: p.auteur.pseudo },
    creeLe: p.creeLe.toISOString(),
  };
}

/** Propositions d'activité d'un groupe (T05.1). L'appartenance au groupe est vérifiée par la route. */
export class ServicePropositions {
  constructor(private readonly prisma: PrismaClient) {}

  async creer(
    groupeId: string,
    auteurId: string,
    { titre, description, lieu }: PropositionValide,
  ): Promise<Proposition> {
    const proposition = await this.prisma.propositionActivite.create({
      data: { groupeId, auteurId, titre, description, lieu },
      select: SELECTION,
    });
    return versProposition(proposition);
  }

  /** Toutes les propositions du groupe, la plus récente d'abord. */
  async lister(groupeId: string): Promise<ListePropositions> {
    // shortcut: sans pagination, un groupe de voyage n'en compte que quelques dizaines.
    const propositions = await this.prisma.propositionActivite.findMany({
      where: { groupeId },
      orderBy: [{ creeLe: 'desc' }, { id: 'desc' }],
      select: SELECTION,
    });
    return { propositions: propositions.map(versProposition) };
  }
}
