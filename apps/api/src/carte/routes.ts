import { schemaIdentifiant } from '@allonzy/shared';
import { Router } from 'express';
import { z } from 'zod';

import { exigerAuthentification, limiteur, QUINZE_MINUTES, utilisateurId } from '../auth/routes';
import type { JetonsAcces } from '../auth/jetons';
import type { PrismaClient } from '../base';
import { exigerMembre, membreCourant } from '../groupes/acces';
import { entrees } from '../validation';
import type { ServiceCarte } from './service';
import type { ServiceTrajets } from './trajets';

/**
 * Lectures de la carte par quart d'heure, par IP et aussi par compte : chacune peut interroger le
 * géocodage (deux lectures, carte et trajets, par ouverture de l'écran) ; large pour un usage
 * normal, freine un script qui épuiserait notre part de Nominatim et d'OSRM.
 */
export const LECTURES_CARTE_PAR_IP = 120;

const params = z.strictObject({ groupeId: schemaIdentifiant });

/** Carte des activités (T10.1) et trajets (T10.2) d'un groupe, réservés à ses membres actifs (montée à la racine de l'API). */
export function routesCarte(
  service: ServiceCarte,
  trajets: ServiceTrajets,
  prisma: PrismaClient,
  jetonsAcces: JetonsAcces,
  lecturesParIp = LECTURES_CARTE_PAR_IP,
): Router {
  const routes = Router();
  // Carte et trajets partagent les plafonds : un trajet peut aussi déclencher le géocodage.
  const lectures = [
    exigerAuthentification(jetonsAcces),
    limiteur(QUINZE_MINUTES, lecturesParIp),
    // Même plafond par compte : plusieurs comptes derrière une IP, ou une IP qui change, restent bornés.
    limiteur(QUINZE_MINUTES, lecturesParIp, {
      keyGenerator: (_req, res) => `compte:${utilisateurId(res)}`,
    }),
    exigerMembre(prisma),
  ];
  routes.get('/groupes/:groupeId/carte', ...lectures, async (req, res) => {
    entrees(req, { params });
    res.json(await service.carte(membreCourant(res).groupeId));
  });
  // Trajets entre activités consécutives du calendrier (T10.2).
  routes.get('/groupes/:groupeId/trajets', ...lectures, async (req, res) => {
    entrees(req, { params });
    res.json(await trajets.trajets(membreCourant(res).groupeId));
  });
  return routes;
}
