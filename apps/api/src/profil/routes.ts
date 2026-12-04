import { schemaCreationProfil } from '@allonzy/shared';
import { Router } from 'express';

import { exigerAuthentification, limiteur, QUINZE_MINUTES, utilisateurId } from '../auth/routes';
import type { JetonsAcces } from '../auth/jetons';
import { entrees } from '../validation';
import type { ServiceProfil } from './service';

/** Essais de création par IP et par quart d'heure : freine le test en masse des pseudos pris. */
export const CREATIONS_PAR_IP = 20;

/** Routes du profil de l'utilisateur connecté (montées sous /profil). */
export function routesProfil(
  service: ServiceProfil,
  jetonsAcces: JetonsAcces,
  creationsParIp = CREATIONS_PAR_IP,
): Router {
  const routes = Router();
  routes.use(exigerAuthentification(jetonsAcces));

  routes.post('/', limiteur(QUINZE_MINUTES, creationsParIp), async (req, res) => {
    const { corps } = entrees(req, { corps: schemaCreationProfil });
    res.status(201).json(await service.creer(utilisateurId(res), corps));
  });

  return routes;
}
