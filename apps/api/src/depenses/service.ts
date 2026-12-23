import {
  calculerSoldes,
  calculerVirements,
  type Depense,
  type ListeDepenses,
  type ListeRemboursements,
  type ListeSoldes,
  partsEgales,
  type RemboursementEffectue,
  type schemaCreationDepense,
  type schemaRemboursement,
} from '@allonzy/shared';
import type { z } from 'zod';

import { Prisma, type PrismaClient } from '../base';
import { ErreurApi } from '../erreurs';

/** Corps de POST /groupes/:groupeId/depenses après validation. */
type DepenseValide = z.output<typeof schemaCreationDepense>;
/** Corps de POST /groupes/:groupeId/remboursements après validation. */
type RemboursementValide = z.output<typeof schemaRemboursement>;
/** Client Prisma ou transaction en cours. */
type Lectures = Pick<PrismaClient, 'groupe' | 'membre' | 'depense' | 'remboursement'>;

/** Champs lus pour renvoyer une dépense : jamais d'e-mail ni d'autre donnée de compte. */
const SELECTION = {
  id: true,
  titre: true,
  montantCentimes: true,
  devise: true,
  date: true,
  creeParId: true,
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
  creeParId: string | null;
  payeur: { id: string; pseudo: string };
  participations: { partCentimes: number; utilisateur: { id: string; pseudo: string } }[];
}

/** Celui qui lit une dépense : décide s'il peut la modifier ou la supprimer. */
export interface Lecteur {
  utilisateurId: string;
  admin: boolean;
}

/** Seul l'auteur de la dépense ou l'administrateur du groupe peut la modifier ou la supprimer. */
function peutModifier(creeParId: string | null, lecteur: Lecteur): boolean {
  return lecteur.admin || creeParId === lecteur.utilisateurId;
}

function versDepense(d: DepenseLue, lecteur: Lecteur): Depense {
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
    peutModifier: peutModifier(d.creeParId, lecteur),
  };
}

const introuvable = () => new ErreurApi(404, 'DEPENSE_INTROUVABLE', 'Cette dépense n’existe pas.');

/** Jour AAAA-MM-JJ en date à minuit UTC, comme la colonne `date` est relue. */
const versDate = (jour: string) => new Date(`${jour}T00:00:00Z`);

/** Ordre d'arrivée dans le groupe ; l'identifiant départage deux arrivées simultanées. */
const ORDRE_ARRIVEE: Prisma.MembreOrderByWithRelationInput[] = [
  { rejointLe: 'asc' },
  { utilisateurId: 'asc' },
];

export interface OptionsDepenses {
  /** Prévient d'une dépense créée (T11.2) ; `auteurId` est la personne qui l'a saisie. */
  surCreation?: (groupeId: string, auteurId: string, depense: Depense) => void;
}

export class ServiceDepenses {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly options: OptionsDepenses = {},
  ) {}

  /**
   * Enregistre une dépense, répartie à parts égales entre les participants. L'appelant a
   * vérifié que l'utilisateur connecté est membre actif du groupe ; le payeur et chaque
   * participant doivent l'être aussi. Le montant est dans la devise du groupe.
   */
  async creer(groupeId: string, auteur: Lecteur, depense: DepenseValide): Promise<Depense> {
    const participations = await this.repartir(groupeId, depense);
    const groupe = await this.prisma.groupe.findUniqueOrThrow({
      where: { id: groupeId },
      select: { devise: true },
    });
    const creee = await this.prisma.depense.create({
      data: {
        groupeId,
        titre: depense.titre,
        montantCentimes: depense.montantCentimes,
        devise: groupe.devise,
        // Sans date, le jour UTC du serveur ; l'app envoie toujours le jour local de l'utilisateur.
        date: versDate(depense.date ?? new Date().toISOString().slice(0, 10)),
        payeurId: depense.payeurId,
        creeParId: auteur.utilisateurId,
        participations: { create: participations },
      },
      select: SELECTION,
    });
    const rendue = versDepense(creee, auteur);
    this.options.surCreation?.(groupeId, auteur.utilisateurId, rendue);
    return rendue;
  }

  /**
   * Remplace une dépense du groupe (titre, montant, payeur, participants, date) et recalcule
   * les parts : les soldes, calculés à la lecture, suivent. Réservé à l'auteur de la dépense ou
   * à l'administrateur. Mêmes règles qu'à la création ; sans date, la dépense garde la sienne.
   */
  async modifier(
    groupeId: string,
    depenseId: string,
    lecteur: Lecteur,
    depense: DepenseValide,
  ): Promise<Depense> {
    await this.exigerModifiable(groupeId, depenseId, lecteur);
    const participations = await this.repartir(groupeId, depense);
    const modifiee = await this.prisma.$transaction(async (tx) => {
      await partagerVerrou(tx, groupeId);
      // updateMany : une dépense supprimée entre-temps répond 404 au lieu d'une erreur Prisma.
      const { count } = await tx.depense.updateMany({
        where: { id: depenseId, groupeId },
        data: {
          titre: depense.titre,
          montantCentimes: depense.montantCentimes,
          ...(depense.date ? { date: versDate(depense.date) } : {}),
          payeurId: depense.payeurId,
        },
      });
      if (count === 0) throw introuvable();
      await tx.participation.deleteMany({ where: { depenseId } });
      await tx.participation.createMany({
        data: participations.map((p) => ({ ...p, depenseId })),
      });
      return tx.depense.findFirstOrThrow({ where: { id: depenseId }, select: SELECTION });
    });
    return versDepense(modifiee, lecteur);
  }

  /** Supprime une dépense du groupe et ses parts. Réservé à l'auteur ou à l'administrateur. */
  async supprimer(groupeId: string, depenseId: string, lecteur: Lecteur): Promise<void> {
    await this.exigerModifiable(groupeId, depenseId, lecteur);
    await this.prisma.$transaction(async (tx) => {
      await partagerVerrou(tx, groupeId);
      // deleteMany : une suppression simultanée ne lève pas d'erreur, le résultat est le même.
      await tx.depense.deleteMany({ where: { id: depenseId, groupeId } });
    });
  }

  /** 404 si la dépense n'est pas dans le groupe, 403 si le lecteur ne peut pas la modifier. */
  private async exigerModifiable(groupeId: string, depenseId: string, lecteur: Lecteur) {
    const existante = await this.prisma.depense.findFirst({
      where: { id: depenseId, groupeId },
      select: { creeParId: true },
    });
    if (!existante) throw introuvable();
    if (!peutModifier(existante.creeParId, lecteur)) {
      throw new ErreurApi(
        403,
        'DEPENSE_NON_MODIFIABLE',
        'Seul l’auteur de la dépense ou l’administrateur peut la modifier ou la supprimer.',
      );
    }
  }

  /**
   * Parts égales des participants, après avoir vérifié que le payeur et chaque participant
   * sont membres actifs du groupe. Les centimes en trop vont aux premiers arrivés (T04.4).
   */
  private async repartir(groupeId: string, depense: DepenseValide) {
    const personnes = [...new Set([depense.payeurId, ...depense.participantIds])];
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
    const choisis = new Set(depense.participantIds);
    const participants = membres.map((m) => m.utilisateurId).filter((id) => choisis.has(id));
    const parts = partsEgales(depense.montantCentimes, participants.length);
    return participants.map((utilisateurId, i) => ({ utilisateurId, partCentimes: parts[i] ?? 0 }));
  }

  /**
   * Dépenses du groupe, la plus récente d'abord, et le coût total du voyage. Le total est une
   * somme en base, indépendante de la liste (qui pourra être paginée), lue sur le même instantané
   * (REPEATABLE READ). L'appelant a vérifié l'appartenance.
   */
  async lister(groupeId: string, lecteur: Lecteur): Promise<ListeDepenses> {
    const [groupe, total, depenses] = await this.prisma.$transaction(
      [
        this.prisma.groupe.findUniqueOrThrow({ where: { id: groupeId }, select: { devise: true } }),
        this.prisma.depense.aggregate({ where: { groupeId }, _sum: { montantCentimes: true } }),
        this.prisma.depense.findMany({
          where: { groupeId },
          orderBy: [{ date: 'desc' }, { creeLe: 'desc' }],
          select: SELECTION,
        }),
      ],
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
    return {
      devise: groupe.devise,
      totalCentimes: total._sum.montantCentimes ?? 0,
      depenses: depenses.map((d) => versDepense(d, lecteur)),
    };
  }

  /**
   * Une dépense du groupe. Filtrée par le groupe dont l'appelant est membre : une dépense
   * d'un autre groupe répond comme une dépense inexistante.
   */
  async lire(groupeId: string, depenseId: string, lecteur: Lecteur): Promise<Depense> {
    const depense = await this.prisma.depense.findFirst({
      where: { id: depenseId, groupeId },
      select: SELECTION,
    });
    if (!depense) throw introuvable();
    return versDepense(depense, lecteur);
  }

  /**
   * Solde de chaque membre, actuel ou parti, calculé sur toutes les dépenses du groupe à partir
   * des parts enregistrées, puis sur les remboursements effectués (T04.7). Membres dans l'ordre
   * d'arrivée. Lectures sur un même instantané (REPEATABLE READ) : une dépense créée entre elles
   * ne fausse pas la somme. L'appelant a vérifié l'appartenance.
   */
  async soldes(groupeId: string): Promise<ListeSoldes> {
    return this.prisma.$transaction((tx) => lireSoldes(tx, groupeId), {
      isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead,
    });
  }

  /**
   * Enregistre un remboursement effectué (T04.7) : `deId` a versé le montant à `aId`. Réservé à
   * ces deux personnes, membres (actuels ou partis) du groupe. Le montant ne dépasse ni la dette
   * de `deId` ni la créance de `aId` : un double envoi est refusé au lieu d'inverser la dette.
   * Les remboursements d'un groupe passent un par un (verrou sur la ligne du groupe).
   */
  async rembourser(
    groupeId: string,
    lecteur: Lecteur,
    remboursement: RemboursementValide,
  ): Promise<RemboursementEffectue> {
    const { deId, aId, montantCentimes } = remboursement;
    if (lecteur.utilisateurId !== deId && lecteur.utilisateurId !== aId) {
      throw new ErreurApi(
        403,
        'REMBOURSEMENT_NON_AUTORISE',
        'Seul celui qui rembourse ou celui qui reçoit peut marquer le remboursement.',
      );
    }
    return this.prisma.$transaction(async (tx) => {
      // Exclusif : attend les modifications et suppressions de dépense en cours (`partagerVerrou`)
      // et les créations (la clé étrangère vers le groupe prend un verrou FOR KEY SHARE).
      await tx.$queryRaw`SELECT 1 FROM "Groupe" WHERE "id" = ${groupeId}::uuid FOR UPDATE`;
      const { devise, soldes } = await lireSoldes(tx, groupeId);
      const de = soldes.find((s) => s.utilisateurId === deId);
      const a = soldes.find((s) => s.utilisateurId === aId);
      if (!de || !a) {
        throw new ErreurApi(
          422,
          'HORS_GROUPE',
          'Les deux personnes doivent faire partie du groupe.',
        );
      }
      if (montantCentimes > -de.soldeCentimes || montantCentimes > a.soldeCentimes) {
        throw new ErreurApi(
          409,
          'REMBOURSEMENT_TROP_ELEVE',
          'Ce remboursement dépasse ce qui reste à payer : les comptes ont peut-être changé.',
        );
      }
      const cree = await tx.remboursement.create({
        data: { groupeId, deId, aId, montantCentimes, devise, creeParId: lecteur.utilisateurId },
        select: { id: true },
      });
      return {
        id: cree.id,
        de: { utilisateurId: de.utilisateurId, pseudo: de.pseudo },
        a: { utilisateurId: a.utilisateurId, pseudo: a.pseudo },
        montantCentimes,
        devise,
      };
    });
  }

  /**
   * Virements qui soldent les comptes du groupe, calculés depuis les soldes (membres partis
   * compris) : le plus gros débiteur rembourse d'abord le plus gros créancier. L'appelant a
   * vérifié l'appartenance.
   */
  async remboursements(groupeId: string): Promise<ListeRemboursements> {
    const { devise, soldes } = await this.soldes(groupeId);
    const membre = ({ utilisateurId, pseudo, parti }: (typeof soldes)[number]) => ({
      utilisateurId,
      pseudo,
      parti,
    });
    return {
      devise,
      remboursements: calculerVirements(soldes).map((v) => ({
        de: membre(v.de),
        a: membre(v.a),
        montantCentimes: v.montantCentimes,
      })),
    };
  }
}

/**
 * Verrou partagé sur la ligne du groupe, pris par les écritures qui peuvent baisser une dette :
 * elles passent ensemble, mais jamais pendant qu'un remboursement vérifie les soldes (FOR UPDATE).
 */
async function partagerVerrou(tx: Prisma.TransactionClient, groupeId: string): Promise<void> {
  await tx.$queryRaw`SELECT 1 FROM "Groupe" WHERE "id" = ${groupeId}::uuid FOR SHARE`;
}

/**
 * Soldes du groupe lus avec `db` : dépenses, puis remboursements effectués, chacun compté comme
 * une dépense de celui qui rembourse dont le bénéficiaire est le seul participant.
 */
async function lireSoldes(db: Lectures, groupeId: string): Promise<ListeSoldes> {
  const groupe = await db.groupe.findUniqueOrThrow({
    where: { id: groupeId },
    select: { devise: true },
  });
  const membres = await db.membre.findMany({
    where: { groupeId },
    orderBy: ORDRE_ARRIVEE,
    select: { partiLe: true, utilisateur: { select: { id: true, pseudo: true } } },
  });
  const depenses = await db.depense.findMany({
    where: { groupeId },
    select: {
      payeurId: true,
      montantCentimes: true,
      participations: { select: { utilisateurId: true, partCentimes: true } },
    },
  });
  const remboursements = await db.remboursement.findMany({
    where: { groupeId },
    select: { deId: true, aId: true, montantCentimes: true },
  });
  const soldes = calculerSoldes(
    membres.map((m) => m.utilisateur.id),
    [
      ...depenses.map((d) => ({
        payeurId: d.payeurId,
        montantCentimes: d.montantCentimes,
        parts: d.participations,
      })),
      ...remboursements.map((r) => ({
        payeurId: r.deId,
        montantCentimes: r.montantCentimes,
        parts: [{ utilisateurId: r.aId, partCentimes: r.montantCentimes }],
      })),
    ],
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
