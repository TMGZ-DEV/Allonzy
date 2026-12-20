import { schemaCreationProposition, schemaIdentifiant } from '@allonzy/shared';
import { type Response, Router } from 'express';
import { z } from 'zod';

import { exigerAuthentification, limiteur, QUINZE_MINUTES, utilisateurId } from '../auth/routes';
import type { JetonsAcces } from '../auth/jetons';
import { type PrismaClient, RoleMembre } from '../base';
import type { Lecteur } from '../depenses/service';
import { exigerMembre, membreCourant } from '../groupes/acces';
import { entrees } from '../validation';
import type { ServicePropositions } from './service';

/** Écritures par IP et par quart d'heure, compteur propre à chaque route (création, suppression) : large pour un usage normal, freine un script. */
export const ECRITURES_PROPOSITION_PAR_IP = 60;

const params = z.strictObject({ groupeId: schemaIdentifiant });
const paramsDetail = z.strictObject({
  groupeId: schemaIdentifiant,
  propositionId: schemaIdentifiant,
});

/** Utilisateur connecté et son rôle dans le groupe de la route (posé par `exigerMembre`). */
function lecteur(res: Response): Lecteur {
  return { utilisateurId: utilisateurId(res), admin: membreCourant(res).role === RoleMembre.ADMIN };
}

/** Propositions d'activité d'un groupe (création, liste, suppression), réservées à ses membres actifs (montées à la racine de l'API). */
export function routesPropositions(
  service: ServicePropositions,
  prisma: PrismaClient,
  jetonsAcces: JetonsAcces,
  ecrituresParIp = ECRITURES_PROPOSITION_PAR_IP,
): Router {
  const routes = Router();
  const chemin = '/groupes/:groupeId/propositions';

  routes.post(
    chemin,
    exigerAuthentification(jetonsAcces),
    limiteur(QUINZE_MINUTES, ecrituresParIp),
    exigerMembre(prisma),
    async (req, res) => {
      const { corps } = entrees(req, { params, corps: schemaCreationProposition });
      res
        .status(201)
        .json(await service.creer(membreCourant(res).groupeId, lecteur(res), corps));
    },
  );

  routes.get(
    chemin,
    exigerAuthentification(jetonsAcces),
    exigerMembre(prisma),
    async (req, res) => {
      entrees(req, { params });
      res.json(await service.lister(membreCourant(res).groupeId, lecteur(res)));
    },
  );

  routes.delete(
    `${chemin}/:propositionId`,
    exigerAuthentification(jetonsAcces),
    limiteur(QUINZE_MINUTES, ecrituresParIp),
    exigerMembre(prisma),
    async (req, res) => {
      const { params: p } = entrees(req, { params: paramsDetail });
      await service.supprimer(membreCourant(res).groupeId, p.propositionId, lecteur(res));
      res.status(204).end();
    },
  );

  return routes;
}
