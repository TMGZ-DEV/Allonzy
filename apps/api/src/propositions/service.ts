import type { ListePropositions, Proposition, schemaCreationProposition } from '@allonzy/shared';
import type { z } from 'zod';

import type { PrismaClient } from '../base';
import { versColonnes, versPosition } from '../carte/position';
import type { Lecteur } from '../depenses/service';
import { ErreurApi } from '../erreurs';

/** Corps de POST /groupes/:groupeId/propositions après validation. */
type PropositionValide = z.output<typeof schemaCreationProposition>;

/** Champs lus pour renvoyer une proposition : de l'auteur, seulement l'identifiant et le pseudo. */
const SELECTION = {
  id: true,
  titre: true,
  description: true,
  lieu: true,
  latitude: true,
  longitude: true,
  creeLe: true,
  auteur: { select: { id: true, pseudo: true } },
} as const;

interface PropositionLue {
  id: string;
  titre: string;
  description: string | null;
  lieu: string | null;
  latitude: number | null;
  longitude: number | null;
  creeLe: Date;
  auteur: { id: string; pseudo: string };
}

/** Seul l'auteur de la proposition ou l'administrateur du groupe peut la supprimer (T05.2). */
function peutSupprimer(auteurId: string, lecteur: Lecteur): boolean {
  return lecteur.admin || auteurId === lecteur.utilisateurId;
}

function versProposition(p: PropositionLue, lecteur: Lecteur): Proposition {
  return {
    id: p.id,
    titre: p.titre,
    description: p.description,
    lieu: p.lieu,
    position: versPosition(p),
    auteur: { utilisateurId: p.auteur.id, pseudo: p.auteur.pseudo },
    creeLe: p.creeLe.toISOString(),
    peutSupprimer: peutSupprimer(p.auteur.id, lecteur),
  };
}

/** Propositions d'activité d'un groupe (T05.1, T05.2). L'appartenance au groupe est vérifiée par la route. */
export class ServicePropositions {
  constructor(private readonly prisma: PrismaClient) {}

  async creer(
    groupeId: string,
    auteur: Lecteur,
    { titre, description, lieu, position }: PropositionValide,
  ): Promise<Proposition> {
    const proposition = await this.prisma.propositionActivite.create({
      data: {
        groupeId,
        auteurId: auteur.utilisateurId,
        titre,
        description,
        lieu,
        ...versColonnes(position),
      },
      select: SELECTION,
    });
    return versProposition(proposition, auteur);
  }

  /** Toutes les propositions du groupe, la plus récente d'abord. */
  async lister(groupeId: string, lecteur: Lecteur): Promise<ListePropositions> {
    // shortcut: sans pagination, un groupe de voyage n'en compte que quelques dizaines.
    const propositions = await this.prisma.propositionActivite.findMany({
      where: { groupeId },
      orderBy: [{ creeLe: 'desc' }, { id: 'desc' }],
      select: SELECTION,
    });
    return { propositions: propositions.map((p) => versProposition(p, lecteur)) };
  }

  /** 404 si la proposition n'est pas dans le groupe, 403 si le lecteur ne peut pas la supprimer. */
  async supprimer(groupeId: string, propositionId: string, lecteur: Lecteur): Promise<void> {
    const existante = await this.prisma.propositionActivite.findFirst({
      where: { id: propositionId, groupeId },
      select: { auteurId: true },
    });
    if (!existante) {
      throw new ErreurApi(404, 'PROPOSITION_INTROUVABLE', 'Cette proposition n’existe plus.');
    }
    if (!peutSupprimer(existante.auteurId, lecteur)) {
      throw new ErreurApi(
        403,
        'PROPOSITION_NON_SUPPRIMABLE',
        'Seul l’auteur de la proposition ou l’administrateur peut la supprimer.',
      );
    }
    // deleteMany : une suppression simultanée ne lève pas d'erreur, le résultat est le même.
    await this.prisma.propositionActivite.deleteMany({ where: { id: propositionId, groupeId } });
  }
}
