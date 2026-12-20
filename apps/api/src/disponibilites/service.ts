import {
  type Disponibilite,
  DISPONIBILITES_MAX_PAR_MEMBRE,
  type ListeCreneaux,
  type ListeDisponibilites,
  meilleursCreneaux,
  type schemaAjoutDisponibilite,
} from '@allonzy/shared';
import type { z } from 'zod';

import type { PrismaClient } from '../base';
import { ErreurApi } from '../erreurs';

/** Corps de POST /groupes/:groupeId/disponibilites après validation. */
type DisponibiliteValide = z.output<typeof schemaAjoutDisponibilite>;

/** Champs lus pour renvoyer une disponibilité : du membre, seulement l'identifiant et le pseudo. */
const SELECTION = {
  id: true,
  debut: true,
  fin: true,
  creeLe: true,
  utilisateur: { select: { id: true, pseudo: true } },
} as const;

interface DisponibiliteLue {
  id: string;
  debut: Date;
  fin: Date;
  creeLe: Date;
  utilisateur: { id: string; pseudo: string };
}

// Colonnes `date` lues à minuit UTC : le jour AAAA-MM-JJ est celui enregistré.
const jour = (date: Date) => date.toISOString().slice(0, 10);

function versDisponibilite(d: DisponibiliteLue): Disponibilite {
  return {
    id: d.id,
    debut: jour(d.debut),
    fin: jour(d.fin),
    membre: { utilisateurId: d.utilisateur.id, pseudo: d.utilisateur.pseudo },
    creeLe: d.creeLe.toISOString(),
  };
}

/** Disponibilités des membres d'un groupe (T09.1, T09.2). L'appartenance au groupe est vérifiée par la route. */
export class ServiceDisponibilites {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly maintenant: () => Date = () => new Date(),
  ) {}

  /** 409 si le membre a déjà `DISPONIBILITES_MAX_PAR_MEMBRE` disponibilités dans ce groupe. */
  async ajouter(
    groupeId: string,
    utilisateurId: string,
    { debut, fin }: DisponibiliteValide,
  ): Promise<Disponibilite> {
    // shortcut: compte puis écrit sans verrou ; deux ajouts simultanés dépassent la borne d'un, sans gravité.
    const nombre = await this.prisma.disponibilite.count({ where: { groupeId, utilisateurId } });
    if (nombre >= DISPONIBILITES_MAX_PAR_MEMBRE) {
      throw new ErreurApi(
        409,
        'DISPONIBILITES_TROP_NOMBREUSES',
        `Tu as déjà ${String(DISPONIBILITES_MAX_PAR_MEMBRE)} disponibilités dans ce groupe.`,
      );
    }
    const disponibilite = await this.prisma.disponibilite.create({
      data: {
        groupeId,
        utilisateurId,
        debut: new Date(`${debut}T00:00:00Z`),
        fin: new Date(`${fin}T00:00:00Z`),
      },
      select: SELECTION,
    });
    return versDisponibilite(disponibilite);
  }

  /** Disponibilités des membres actifs du groupe, dans l'ordre chronologique. */
  async lister(groupeId: string): Promise<ListeDisponibilites> {
    // shortcut: sans pagination, bornée par DISPONIBILITES_MAX_PAR_MEMBRE et le nombre de membres.
    const disponibilites = await this.prisma.disponibilite.findMany({
      where: {
        groupeId,
        // Un membre parti (ou retiré) n'est plus du voyage : ses disponibilités ne comptent plus.
        utilisateur: { groupes: { some: { groupeId, partiLe: null } } },
      },
      orderBy: [{ debut: 'asc' }, { fin: 'asc' }, { creeLe: 'asc' }, { id: 'asc' }],
      select: SELECTION,
    });
    return { disponibilites: disponibilites.map(versDisponibilite) };
  }

  /**
   * Meilleurs créneaux à venir du groupe (T09.3), recalculés à chaque lecture à partir des
   * disponibilités des membres actifs : un ajout ou un retrait se voit à la lecture suivante.
   */
  async creneaux(groupeId: string, dureeMin: number): Promise<ListeCreneaux> {
    const { disponibilites } = await this.lister(groupeId);
    // shortcut: « aujourd'hui » en UTC ; entre minuit et 1 h ou 2 h à Paris, la veille compte encore.
    const aujourdhui = jour(this.maintenant());
    return { dureeMin, creneaux: meilleursCreneaux(disponibilites, dureeMin, aujourdhui) };
  }

  /**
   * Retire une disponibilité de son auteur (T09.2) : 404 si elle n'est pas (ou plus) dans le
   * groupe, 403 si elle appartient à un autre membre, administrateur compris.
   */
  async retirer(groupeId: string, disponibiliteId: string, utilisateurId: string): Promise<void> {
    const existante = await this.prisma.disponibilite.findFirst({
      where: { id: disponibiliteId, groupeId },
      select: { utilisateurId: true },
    });
    if (!existante) {
      throw new ErreurApi(
        404,
        'DISPONIBILITE_INTROUVABLE',
        'Cette disponibilité n’est plus dans le groupe.',
      );
    }
    if (existante.utilisateurId !== utilisateurId) {
      throw new ErreurApi(
        403,
        'DISPONIBILITE_NON_SUPPRIMABLE',
        'Tu ne peux retirer que tes propres disponibilités.',
      );
    }
    // deleteMany : un retrait simultané ne lève pas d'erreur, le résultat est le même.
    await this.prisma.disponibilite.deleteMany({
      where: { id: disponibiliteId, groupeId, utilisateurId },
    });
  }
}
