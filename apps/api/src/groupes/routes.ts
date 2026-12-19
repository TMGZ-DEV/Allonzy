import { schemaCreationGroupe } from '@allonzy/shared';
import { Router } from 'express';

import { exigerAuthentification, limiteur, QUINZE_MINUTES, utilisateurId } from '../auth/routes';
import type { JetonsAcces } from '../auth/jetons';
import { entrees } from '../validation';
import type { ServiceGroupes } from './service';

/** Groupes créés par IP et par quart d'heure : freine la création en masse. */
export const CREATIONS_GROUPE_PAR_IP = 20;

/** Routes des groupes de l'utilisateur connecté (montées sous /groupes). */
export function routesGroupes(
  service: ServiceGroupes,
  jetonsAcces: JetonsAcces,
  creationsParIp = CREATIONS_GROUPE_PAR_IP,
): Router {
  const routes = Router();
  routes.use(exigerAuthentification(jetonsAcces));

  routes.post('/', limiteur(QUINZE_MINUTES, creationsParIp), async (req, res) => {
    const { corps } = entrees(req, { corps: schemaCreationGroupe });
    res.status(201).json(await service.creer(utilisateurId(res), corps));
  });

  return routes;
}
