import { schemaIdentifiant } from '@allonzy/shared';
import { Router } from 'express';
import { z } from 'zod';

import { exigerAuthentification, limiteur, QUINZE_MINUTES } from '../auth/routes';
import type { JetonsAcces } from '../auth/jetons';
import type { PrismaClient } from '../base';
import { exigerMembre, membreCourant } from '../groupes/acces';
import { entrees } from '../validation';
import type { ServiceCarte } from './service';

/**
 * Lectures de la carte par IP et par quart d'heure : chacune peut interroger le service de
 * géocodage ; large pour un usage normal, freine un script qui épuiserait notre part de Nominatim.
 */
export const LECTURES_CARTE_PAR_IP = 60;

const params = z.strictObject({ groupeId: schemaIdentifiant });

/** Carte des activités d'un groupe (T10.1), réservée à ses membres actifs (montée à la racine de l'API). */
export function routesCarte(
  service: ServiceCarte,
  prisma: PrismaClient,
  jetonsAcces: JetonsAcces,
  lecturesParIp = LECTURES_CARTE_PAR_IP,
): Router {
  const routes = Router();
  routes.get(
    '/groupes/:groupeId/carte',
    exigerAuthentification(jetonsAcces),
    limiteur(QUINZE_MINUTES, lecturesParIp),
    exigerMembre(prisma),
    async (req, res) => {
      entrees(req, { params });
      res.json(await service.carte(membreCourant(res).groupeId));
    },
  );
  return routes;
}
