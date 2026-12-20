import { schemaAjoutElement, schemaIdentifiant } from '@allonzy/shared';
import { Router } from 'express';
import { z } from 'zod';

import { exigerAuthentification, limiteur, QUINZE_MINUTES } from '../auth/routes';
import type { JetonsAcces } from '../auth/jetons';
import type { PrismaClient } from '../base';
import { exigerMembre, membreCourant } from '../groupes/acces';
import { entrees } from '../validation';
import type { ServiceListes } from './service';

/** Écritures par IP et par quart d'heure : large pour remplir une liste, freine un script. */
export const ECRITURES_LISTE_PAR_IP = 120;

const params = z.strictObject({ groupeId: schemaIdentifiant });
const paramsElement = z.strictObject({
  groupeId: schemaIdentifiant,
  elementId: schemaIdentifiant,
});

/** Liste commune d'un groupe et ses éléments, réservés à ses membres actifs (montés à la racine de l'API). */
export function routesListes(
  service: ServiceListes,
  prisma: PrismaClient,
  jetonsAcces: JetonsAcces,
  ecrituresParIp = ECRITURES_LISTE_PAR_IP,
): Router {
  const routes = Router();

  routes.get(
    '/groupes/:groupeId/liste',
    exigerAuthentification(jetonsAcces),
    exigerMembre(prisma),
    async (req, res) => {
      entrees(req, { params });
      res.json(await service.commune(membreCourant(res).groupeId));
    },
  );

  routes.post(
    '/groupes/:groupeId/liste/elements',
    exigerAuthentification(jetonsAcces),
    limiteur(QUINZE_MINUTES, ecrituresParIp),
    exigerMembre(prisma),
    async (req, res) => {
      const { corps } = entrees(req, { params, corps: schemaAjoutElement });
      res.status(201).json(await service.ajouter(membreCourant(res).groupeId, corps));
    },
  );

  // Tout membre actif peut retirer un élément, comme il peut en ajouter (T06.2).
  routes.delete(
    '/groupes/:groupeId/liste/elements/:elementId',
    exigerAuthentification(jetonsAcces),
    limiteur(QUINZE_MINUTES, ecrituresParIp),
    exigerMembre(prisma),
    async (req, res) => {
      const { params: p } = entrees(req, { params: paramsElement });
      await service.retirer(membreCourant(res).groupeId, p.elementId);
      res.status(204).end();
    },
  );

  return routes;
}
