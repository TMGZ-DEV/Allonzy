import { schemaAjoutMembre, schemaCreationGroupe, schemaIdentifiant } from '@allonzy/shared';
import { Router } from 'express';
import { z } from 'zod';

import { exigerAuthentification, limiteur, QUINZE_MINUTES, utilisateurId } from '../auth/routes';
import type { JetonsAcces } from '../auth/jetons';
import type { PrismaClient } from '../base';
import { exigerAdmin, membreCourant } from './acces';
import { entrees } from '../validation';
import type { ServiceGroupes } from './service';

export interface LimitesGroupes {
  /** Groupes créés par IP et par quart d'heure : freine la création en masse. */
  creationParIp: number;
  /** Ajouts de membres par IP et par quart d'heure : freine la recherche de pseudos au hasard. */
  ajoutMembreParIp: number;
}

export const LIMITES_GROUPES: LimitesGroupes = { creationParIp: 20, ajoutMembreParIp: 30 };

/** Routes des groupes de l'utilisateur connecté (montées sous /groupes). */
export function routesGroupes(
  service: ServiceGroupes,
  prisma: PrismaClient,
  jetonsAcces: JetonsAcces,
  limites: LimitesGroupes = LIMITES_GROUPES,
): Router {
  const routes = Router();
  routes.use(exigerAuthentification(jetonsAcces));

  routes.post('/', limiteur(QUINZE_MINUTES, limites.creationParIp), async (req, res) => {
    const { corps } = entrees(req, { corps: schemaCreationGroupe });
    res.status(201).json(await service.creer(utilisateurId(res), corps));
  });

  // Ajout d'un compte existant par son pseudo, réservé à l'administrateur.
  routes.post(
    '/:groupeId/membres',
    limiteur(QUINZE_MINUTES, limites.ajoutMembreParIp),
    exigerAdmin(prisma),
    async (req, res) => {
      const { corps } = entrees(req, {
        params: z.strictObject({ groupeId: schemaIdentifiant }),
        corps: schemaAjoutMembre,
      });
      res.status(201).json(await service.ajouterMembre(membreCourant(res).groupeId, corps.pseudo));
    },
  );

  return routes;
}
