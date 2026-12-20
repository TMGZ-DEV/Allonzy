import { schemaCreationActivite, schemaIdentifiant } from '@allonzy/shared';
import { Router } from 'express';
import { z } from 'zod';

import { exigerAuthentification, limiteur, QUINZE_MINUTES, utilisateurId } from '../auth/routes';
import type { JetonsAcces } from '../auth/jetons';
import type { PrismaClient } from '../base';
import { exigerMembre, membreCourant } from '../groupes/acces';
import { entrees } from '../validation';
import type { ServiceCalendrier } from './service';

/** Créations par IP et par quart d'heure : large pour un usage normal, freine un script. */
export const ECRITURES_ACTIVITE_PAR_IP = 60;

const params = z.strictObject({ groupeId: schemaIdentifiant });

/** Calendrier commun d'un groupe (création, liste), réservé à ses membres actifs (monté à la racine de l'API). */
export function routesCalendrier(
  service: ServiceCalendrier,
  prisma: PrismaClient,
  jetonsAcces: JetonsAcces,
  ecrituresParIp = ECRITURES_ACTIVITE_PAR_IP,
): Router {
  const routes = Router();
  const chemin = '/groupes/:groupeId/activites';

  routes.post(
    chemin,
    exigerAuthentification(jetonsAcces),
    limiteur(QUINZE_MINUTES, ecrituresParIp),
    exigerMembre(prisma),
    async (req, res) => {
      const { corps } = entrees(req, { params, corps: schemaCreationActivite });
      res
        .status(201)
        .json(await service.creer(membreCourant(res).groupeId, utilisateurId(res), corps));
    },
  );

  routes.get(
    chemin,
    exigerAuthentification(jetonsAcces),
    exigerMembre(prisma),
    async (req, res) => {
      entrees(req, { params });
      res.json(await service.lister(membreCourant(res).groupeId));
    },
  );

  return routes;
}
