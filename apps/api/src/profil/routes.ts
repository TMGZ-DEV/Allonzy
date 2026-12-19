import { schemaCreationProfil, schemaModificationProfil } from '@allonzy/shared';
import { Router } from 'express';

import { exigerAuthentification, limiteur, QUINZE_MINUTES, utilisateurId } from '../auth/routes';
import type { JetonsAcces } from '../auth/jetons';
import { entrees } from '../validation';
import type { ServiceProfil } from './service';

/**
 * Essais de création ou de modification par IP et par quart d'heure : freine le test
 * en masse des pseudos pris.
 */
export const CREATIONS_PAR_IP = 20;

/** Routes du profil de l'utilisateur connecté (montées sous /profil). */
export function routesProfil(
  service: ServiceProfil,
  jetonsAcces: JetonsAcces,
  creationsParIp = CREATIONS_PAR_IP,
): Router {
  const routes = Router();
  routes.use(exigerAuthentification(jetonsAcces));
  const limite = limiteur(QUINZE_MINUTES, creationsParIp);

  routes.get('/', async (req, res) => {
    entrees(req);
    res.json(await service.lire(utilisateurId(res)));
  });

  routes.post('/', limite, async (req, res) => {
    const { corps } = entrees(req, { corps: schemaCreationProfil });
    res.status(201).json(await service.creer(utilisateurId(res), corps));
  });

  routes.put('/', limite, async (req, res) => {
    const { corps } = entrees(req, { corps: schemaModificationProfil });
    res.json(await service.modifier(utilisateurId(res), corps));
  });

  // Suppression du compte (T01.2) : la confirmation est demandée par l'application.
  routes.delete('/', limite, async (req, res) => {
    entrees(req);
    await service.supprimer(utilisateurId(res));
    res.status(204).end();
  });

  return routes;
}
