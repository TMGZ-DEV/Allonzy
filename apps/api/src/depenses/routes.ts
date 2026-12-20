import {
  schemaCreationDepense,
  schemaIdentifiant,
  schemaModificationDepense,
  schemaRemboursement,
} from '@allonzy/shared';
import { type Response, Router } from 'express';
import { z } from 'zod';

import { exigerAuthentification, limiteur, QUINZE_MINUTES, utilisateurId } from '../auth/routes';
import type { JetonsAcces } from '../auth/jetons';
import { type PrismaClient, RoleMembre } from '../base';
import { exigerMembre, membreCourant } from '../groupes/acces';
import { entrees } from '../validation';
import type { Lecteur, ServiceDepenses } from './service';

/** Écritures par IP et par quart d'heure, compteur propre à chaque route (création, modification, suppression, remboursement) : large pour un usage normal, freine un script. */
export const ECRITURES_DEPENSE_PAR_IP = 120;

/** Utilisateur connecté et son rôle dans le groupe de la route (posé par `exigerMembre`). */
function lecteur(res: Response): Lecteur {
  return { utilisateurId: utilisateurId(res), admin: membreCourant(res).role === RoleMembre.ADMIN };
}

const params = z.strictObject({ groupeId: schemaIdentifiant });
const paramsDetail = z.strictObject({ groupeId: schemaIdentifiant, depenseId: schemaIdentifiant });

/** Dépenses d'un groupe, réservées à ses membres actifs (montées à la racine de l'API). */
export function routesDepenses(
  service: ServiceDepenses,
  prisma: PrismaClient,
  jetonsAcces: JetonsAcces,
  ecrituresParIp = ECRITURES_DEPENSE_PAR_IP,
): Router {
  const routes = Router();
  const chemin = '/groupes/:groupeId/depenses';

  routes.post(
    chemin,
    exigerAuthentification(jetonsAcces),
    limiteur(QUINZE_MINUTES, ecrituresParIp),
    exigerMembre(prisma),
    async (req, res) => {
      const { corps } = entrees(req, { params, corps: schemaCreationDepense });
      res.status(201).json(await service.creer(membreCourant(res).groupeId, lecteur(res), corps));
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

  routes.get(
    `${chemin}/:depenseId`,
    exigerAuthentification(jetonsAcces),
    exigerMembre(prisma),
    async (req, res) => {
      const { params: p } = entrees(req, { params: paramsDetail });
      res.json(await service.lire(membreCourant(res).groupeId, p.depenseId, lecteur(res)));
    },
  );

  // Modifier ou supprimer : réservé à l'auteur de la dépense ou à l'administrateur (service).
  routes.put(
    `${chemin}/:depenseId`,
    exigerAuthentification(jetonsAcces),
    limiteur(QUINZE_MINUTES, ecrituresParIp),
    exigerMembre(prisma),
    async (req, res) => {
      const { params: p, corps } = entrees(req, {
        params: paramsDetail,
        corps: schemaModificationDepense,
      });
      res.json(
        await service.modifier(membreCourant(res).groupeId, p.depenseId, lecteur(res), corps),
      );
    },
  );

  routes.delete(
    `${chemin}/:depenseId`,
    exigerAuthentification(jetonsAcces),
    limiteur(QUINZE_MINUTES, ecrituresParIp),
    exigerMembre(prisma),
    async (req, res) => {
      const { params: p } = entrees(req, { params: paramsDetail });
      await service.supprimer(membreCourant(res).groupeId, p.depenseId, lecteur(res));
      res.status(204).end();
    },
  );

  routes.get(
    '/groupes/:groupeId/soldes',
    exigerAuthentification(jetonsAcces),
    exigerMembre(prisma),
    async (req, res) => {
      entrees(req, { params });
      res.json(await service.soldes(membreCourant(res).groupeId));
    },
  );

  routes.get(
    '/groupes/:groupeId/remboursements',
    exigerAuthentification(jetonsAcces),
    exigerMembre(prisma),
    async (req, res) => {
      entrees(req, { params });
      res.json(await service.remboursements(membreCourant(res).groupeId));
    },
  );

  // Marquer un remboursement effectué : réservé à celui qui rembourse ou qui reçoit (service).
  routes.post(
    '/groupes/:groupeId/remboursements',
    exigerAuthentification(jetonsAcces),
    limiteur(QUINZE_MINUTES, ecrituresParIp),
    exigerMembre(prisma),
    async (req, res) => {
      const { corps } = entrees(req, { params, corps: schemaRemboursement });
      res
        .status(201)
        .json(await service.rembourser(membreCourant(res).groupeId, lecteur(res), corps));
    },
  );

  return routes;
}
