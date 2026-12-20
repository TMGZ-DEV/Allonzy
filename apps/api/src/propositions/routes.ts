import { schemaCreationProposition, schemaIdentifiant } from '@allonzy/shared';
import { Router } from 'express';
import { z } from 'zod';

import { exigerAuthentification, limiteur, QUINZE_MINUTES, utilisateurId } from '../auth/routes';
import type { JetonsAcces } from '../auth/jetons';
import type { PrismaClient } from '../base';
import { exigerMembre, membreCourant } from '../groupes/acces';
import { entrees } from '../validation';
import type { ServicePropositions } from './service';

/** Créations par IP et par quart d'heure : large pour un usage normal, freine un script. */
export const CREATIONS_PROPOSITION_PAR_IP = 60;

const params = z.strictObject({ groupeId: schemaIdentifiant });

/** Propositions d'activité d'un groupe, réservées à ses membres actifs (montées à la racine de l'API). */
export function routesPropositions(
  service: ServicePropositions,
  prisma: PrismaClient,
  jetonsAcces: JetonsAcces,
  creationsParIp = CREATIONS_PROPOSITION_PAR_IP,
): Router {
  const routes = Router();
  const chemin = '/groupes/:groupeId/propositions';

  routes.post(
    chemin,
    exigerAuthentification(jetonsAcces),
    limiteur(QUINZE_MINUTES, creationsParIp),
    exigerMembre(prisma),
    async (req, res) => {
      const { corps } = entrees(req, { params, corps: schemaCreationProposition });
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
