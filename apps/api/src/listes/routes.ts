import { schemaIdentifiant } from '@allonzy/shared';
import { Router } from 'express';
import { z } from 'zod';

import { exigerAuthentification } from '../auth/routes';
import type { JetonsAcces } from '../auth/jetons';
import type { PrismaClient } from '../base';
import { exigerMembre, membreCourant } from '../groupes/acces';
import { entrees } from '../validation';
import type { ServiceListes } from './service';

const params = z.strictObject({ groupeId: schemaIdentifiant });

/** Liste commune d'un groupe, réservée à ses membres actifs (montée à la racine de l'API). */
export function routesListes(
  service: ServiceListes,
  prisma: PrismaClient,
  jetonsAcces: JetonsAcces,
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

  return routes;
}
