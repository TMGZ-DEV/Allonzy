import {
  ELEMENTS_LISTE_MAX,
  type ElementPersonnel,
  type ListePersonnelle,
  schemaAjoutElement,
  schemaCocheElement,
  schemaIdentifiant,
} from '@allonzy/shared';
import { Router } from 'express';
import { z } from 'zod';

import { exigerAuthentification, limiteur, QUINZE_MINUTES, utilisateurId } from '../auth/routes';
import type { JetonsAcces } from '../auth/jetons';
import type { PrismaClient } from '../base';
import { ErreurApi } from '../erreurs';
import { entrees } from '../validation';
import { ECRITURES_LISTE_PAR_IP } from './routes';

type AjoutValide = z.output<typeof schemaAjoutElement>;
type CocheValide = z.output<typeof schemaCocheElement>;

const SELECTION = { id: true, libelle: true, creeLe: true, fait: true } as const;

function versElement(e: { id: string; libelle: string; creeLe: Date; fait: boolean }) {
  return { ...e, creeLe: e.creeLe.toISOString() } satisfies ElementPersonnel;
}

const introuvable = () =>
  new ErreurApi(404, 'ELEMENT_INTROUVABLE', 'Cet élément n’est plus dans la liste.');

/**
 * Liste personnelle de l'utilisateur connecté (T06.4). Chaque requête filtre par son identifiant :
 * l'élément d'un autre utilisateur répond 404, comme un élément inexistant.
 */
export class ServiceListePersonnelle {
  constructor(private readonly prisma: PrismaClient) {}

  /** Éléments à faire d'abord, cochés en bas, chacun du plus ancien au plus récent. */
  async lire(utilisateurId: string): Promise<ListePersonnelle> {
    const elements = await this.prisma.elementPersonnel.findMany({
      where: { utilisateurId },
      orderBy: [{ fait: 'asc' }, { creeLe: 'asc' }, { id: 'asc' }],
      select: SELECTION,
    });
    return { elements: elements.map(versElement) };
  }

  /** Ajoute un élément ; 409 si la liste est pleine. */
  async ajouter(utilisateurId: string, { libelle }: AjoutValide): Promise<ElementPersonnel> {
    // Verrou sur la ligne de l'utilisateur : deux ajouts simultanés comptent l'un après l'autre ;
    // « NO KEY » laisse passer les insertions qui le référencent (adhésion, dépense, message).
    const element = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT 1 FROM "Utilisateur" WHERE "id" = ${utilisateurId}::uuid FOR NO KEY UPDATE`;
      const nombre = await tx.elementPersonnel.count({ where: { utilisateurId } });
      if (nombre >= ELEMENTS_LISTE_MAX) {
        throw new ErreurApi(
          409,
          'LISTE_PLEINE',
          `La liste compte déjà ${String(ELEMENTS_LISTE_MAX)} éléments.`,
        );
      }
      return tx.elementPersonnel.create({ data: { utilisateurId, libelle }, select: SELECTION });
    });
    return versElement(element);
  }

  /** Retire un élément de sa liste ; 404 s'il n'y est pas. */
  async retirer(utilisateurId: string, elementId: string): Promise<void> {
    const { count } = await this.prisma.elementPersonnel.deleteMany({
      where: { id: elementId, utilisateurId },
    });
    if (count === 0) throw introuvable();
  }

  /** Coche ou décoche un élément de sa liste ; 404 s'il n'y est pas. */
  async cocher(
    utilisateurId: string,
    elementId: string,
    { fait }: CocheValide,
  ): Promise<ElementPersonnel> {
    const { count } = await this.prisma.elementPersonnel.updateMany({
      where: { id: elementId, utilisateurId },
      data: { fait },
    });
    if (count === 0) throw introuvable();
    const element = await this.prisma.elementPersonnel.findFirst({
      where: { id: elementId, utilisateurId },
      select: SELECTION,
    });
    if (!element) throw introuvable();
    return versElement(element);
  }
}

const paramsElement = z.strictObject({ elementId: schemaIdentifiant });

/**
 * Liste personnelle de l'utilisateur connecté (T06.4), sans identifiant d'utilisateur dans
 * l'adresse : on ne peut viser que la sienne (montées à la racine de l'API).
 */
export function routesListePersonnelle(
  service: ServiceListePersonnelle,
  jetonsAcces: JetonsAcces,
  ecrituresParIp = ECRITURES_LISTE_PAR_IP,
): Router {
  const routes = Router();
  const auth = exigerAuthentification(jetonsAcces);
  const limite = limiteur(QUINZE_MINUTES, ecrituresParIp);

  routes.get('/liste-personnelle', auth, async (req, res) => {
    entrees(req);
    res.json(await service.lire(utilisateurId(res)));
  });

  routes.post('/liste-personnelle/elements', auth, limite, async (req, res) => {
    const { corps } = entrees(req, { corps: schemaAjoutElement });
    res.status(201).json(await service.ajouter(utilisateurId(res), corps));
  });

  routes.delete('/liste-personnelle/elements/:elementId', auth, limite, async (req, res) => {
    const { params } = entrees(req, { params: paramsElement });
    await service.retirer(utilisateurId(res), params.elementId);
    res.status(204).end();
  });

  routes.patch('/liste-personnelle/elements/:elementId', auth, limite, async (req, res) => {
    const { params, corps } = entrees(req, { params: paramsElement, corps: schemaCocheElement });
    res.json(await service.cocher(utilisateurId(res), params.elementId, corps));
  });

  return routes;
}
