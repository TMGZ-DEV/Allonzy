import {
  calculerSoldes,
  type Depense,
  type ListeDepenses,
  type ListeSoldes,
  partsEgales,
  type schemaCreationDepense,
} from '@allonzy/shared';
import type { z } from 'zod';

import { Prisma, type PrismaClient } from '../base';
import { ErreurApi } from '../erreurs';

/** Corps de POST /groupes/:groupeId/depenses après validation. */
type DepenseValide = z.output<typeof schemaCreationDepense>;

/** Champs lus pour renvoyer une dépense : jamais d'e-mail ni d'autre donnée de compte. */
const SELECTION = {
  id: true,
  titre: true,
  montantCentimes: true,
  devise: true,
  date: true,
  payeur: { select: { id: true, pseudo: true } },
  participations: {
    select: { partCentimes: true, utilisateur: { select: { id: true, pseudo: true } } },
    orderBy: { utilisateur: { pseudoCle: 'asc' } },
  },
} as const;

interface DepenseLue {
  id: string;
  titre: string;
  montantCentimes: number;
  devise: string;
  date: Date;
  payeur: { id: string; pseudo: string };
  participations: { partCentimes: number; utilisateur: { id: string; pseudo: string } }[];
}

function versDepense(d: DepenseLue): Depense {
  return {
    id: d.id,
    titre: d.titre,
    montantCentimes: d.montantCentimes,
    devise: d.devise,
    // Colonne `date` lue à minuit UTC : le jour AAAA-MM-JJ est celui enregistré.
    date: d.date.toISOString().slice(0, 10),
    payeur: { utilisateurId: d.payeur.id, pseudo: d.payeur.pseudo },
    participants: d.participations.map((p) => ({
      utilisateurId: p.utilisateur.id,
      pseudo: p.utilisateur.pseudo,
      partCentimes: p.partCentimes,
    })),
  };
}

/** Ordre d'arrivée dans le groupe ; l'identifiant départage deux arrivées simultanées. */
const ORDRE_ARRIVEE: Prisma.MembreOrderByWithRelationInput[] = [
  { rejointLe: 'asc' },
  { utilisateurId: 'asc' },
];

export class ServiceDepenses {
  constructor(private readonly prisma: PrismaClient) {}

  /**
   * Enregistre une dépense, répartie à parts égales entre les participants. L'appelant a
   * vérifié que l'utilisateur connecté est membre actif du groupe ; le payeur et chaque
   * participant doivent l'être aussi. Le montant est dans la devise du groupe.
   */
  async creer(groupeId: string, auteurId: string, depense: DepenseValide): Promise<Depense> {
    const personnes = [...new Set([depense.payeurId, ...depense.participantIds])];
    // Ordre d'arrivée dans le groupe : celui qui reçoit les centimes en trop (T04.4).
    const membres = await this.prisma.membre.findMany({
      where: {
        groupeId,
        utilisateurId: { in: personnes },
        partiLe: null,
        utilisateur: { supprimeLe: null },
      },
      orderBy: ORDRE_ARRIVEE,
      select: { utilisateurId: true },
    });
    if (membres.length !== personnes.length) {
      throw new ErreurApi(
        422,
        'HORS_GROUPE',
        'Le payeur et les participants doivent faire partie du groupe.',
      );
    }
    const groupe = await this.prisma.groupe.findUniqueOrThrow({
      where: { id: groupeId },
      select: { devise: true },
    });
    const choisis = new Set(depense.participantIds);
    const participants = membres.map((m) => m.utilisateurId).filter((id) => choisis.has(id));
    const parts = partsEgales(depense.montantCentimes, participants.length);
    const creee = await this.prisma.depense.create({
      data: {
        groupeId,
        titre: depense.titre,
        montantCentimes: depense.montantCentimes,
        devise: groupe.devise,
        // Sans date, le jour UTC du serveur ; l'app envoie toujours le jour local de l'utilisateur.
        date: new Date(`${depense.date ?? new Date().toISOString().slice(0, 10)}T00:00:00Z`),
        payeurId: depense.payeurId,
        creeParId: auteurId,
        participations: {
          create: participants.map((utilisateurId, i) => ({
            utilisateurId,
            partCentimes: parts[i] ?? 0,
          })),
        },
      },
      select: SELECTION,
    });
    return versDepense(creee);
  }

  /** Dépenses du groupe, la plus récente d'abord. L'appelant a vérifié l'appartenance. */
  async lister(groupeId: string): Promise<ListeDepenses> {
    const [groupe, depenses] = await Promise.all([
      this.prisma.groupe.findUniqueOrThrow({ where: { id: groupeId }, select: { devise: true } }),
      this.prisma.depense.findMany({
        where: { groupeId },
        orderBy: [{ date: 'desc' }, { creeLe: 'desc' }],
        select: SELECTION,
      }),
    ]);
    return { devise: groupe.devise, depenses: depenses.map(versDepense) };
  }

  /**
   * Une dépense du groupe. Filtrée par le groupe dont l'appelant est membre : une dépense
   * d'un autre groupe répond comme une dépense inexistante.
   */
  async lire(groupeId: string, depenseId: string): Promise<Depense> {
    const depense = await this.prisma.depense.findFirst({
      where: { id: depenseId, groupeId },
      select: SELECTION,
    });
    if (!depense) throw new ErreurApi(404, 'DEPENSE_INTROUVABLE', 'Cette dépense n’existe pas.');
    return versDepense(depense);
  }

  /**
   * Solde de chaque membre, actuel ou parti, calculé sur toutes les dépenses du groupe à partir
   * des parts enregistrées. Membres dans l'ordre d'arrivée. Lectures sur un même instantané
   * (REPEATABLE READ) : une dépense créée entre elles ne fausse pas la somme. L'appelant a vérifié l'appartenance.
   */
  async soldes(groupeId: string): Promise<ListeSoldes> {
    const [groupe, membres, depenses] = await this.prisma.$transaction(
      [
        this.prisma.groupe.findUniqueOrThrow({ where: { id: groupeId }, select: { devise: true } }),
        this.prisma.membre.findMany({
          where: { groupeId },
          orderBy: ORDRE_ARRIVEE,
          select: { partiLe: true, utilisateur: { select: { id: true, pseudo: true } } },
        }),
        this.prisma.depense.findMany({
          where: { groupeId },
          select: {
            payeurId: true,
            montantCentimes: true,
            participations: { select: { utilisateurId: true, partCentimes: true } },
          },
        }),
      ],
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
    const soldes = calculerSoldes(
      membres.map((m) => m.utilisateur.id),
      depenses.map((d) => ({
        payeurId: d.payeurId,
        montantCentimes: d.montantCentimes,
        parts: d.participations,
      })),
    );
    return {
      devise: groupe.devise,
      soldes: membres.map((m) => ({
        utilisateurId: m.utilisateur.id,
        pseudo: m.utilisateur.pseudo,
        soldeCentimes: soldes.get(m.utilisateur.id) ?? 0,
        parti: m.partiLe !== null,
      })),
    };
  }
}
