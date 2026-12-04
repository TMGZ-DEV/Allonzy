import { schemaCreationProfil } from '@allonzy/shared';
import { Router } from 'express';

import { exigerAuthentification, utilisateurId } from '../auth/routes';
import type { JetonsAcces } from '../auth/jetons';
import { entrees } from '../validation';
import type { ServiceProfil } from './service';

/** Routes du profil de l'utilisateur connecté (montées sous /profil). */
export function routesProfil(service: ServiceProfil, jetonsAcces: JetonsAcces): Router {
  const routes = Router();
  routes.use(exigerAuthentification(jetonsAcces));

  routes.post('/', async (req, res) => {
    const { corps } = entrees(req, { corps: schemaCreationProfil });
    res.status(201).json(await service.creer(utilisateurId(res), corps));
  });

  return routes;
}
