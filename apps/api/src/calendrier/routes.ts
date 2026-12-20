import {
  schemaCreationActivite,
  schemaIdentifiant,
  schemaModificationActivite,
} from '@allonzy/shared';
import { type Response, Router } from 'express';
import { z } from 'zod';

import { exigerAuthentification, limiteur, QUINZE_MINUTES, utilisateurId } from '../auth/routes';
import type { JetonsAcces } from '../auth/jetons';
import { type PrismaClient, RoleMembre } from '../base';
import type { Lecteur } from '../depenses/service';
import { exigerMembre, membreCourant } from '../groupes/acces';
import { entrees } from '../validation';
import type { ServiceCalendrier } from './service';

/** Écritures par IP et par quart d'heure, compteur propre à chaque route (création, modification, retrait) : large pour un usage normal, freine un script. */
export const ECRITURES_ACTIVITE_PAR_IP = 60;

const params = z.strictObject({ groupeId: schemaIdentifiant });
const paramsDetail = z.strictObject({ groupeId: schemaIdentifiant, activiteId: schemaIdentifiant });

/** Utilisateur connecté et son rôle dans le groupe de la route (posé par `exigerMembre`). */
function lecteur(res: Response): Lecteur {
  return { utilisateurId: utilisateurId(res), admin: membreCourant(res).role === RoleMembre.ADMIN };
}

/** Calendrier commun d'un groupe (création, liste, modification, retrait), réservé à ses membres actifs (monté à la racine de l'API). */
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

  // Modifier ou retirer : réservé à l'auteur de l'activité ou à l'administrateur (service).
  routes.put(
    `${chemin}/:activiteId`,
    exigerAuthentification(jetonsAcces),
    limiteur(QUINZE_MINUTES, ecrituresParIp),
    exigerMembre(prisma),
    async (req, res) => {
      const { params: p, corps } = entrees(req, {
        params: paramsDetail,
        corps: schemaModificationActivite,
      });
      res.json(
        await service.modifier(membreCourant(res).groupeId, p.activiteId, lecteur(res), corps),
      );
    },
  );

  routes.delete(
    `${chemin}/:activiteId`,
    exigerAuthentification(jetonsAcces),
    limiteur(QUINZE_MINUTES, ecrituresParIp),
    exigerMembre(prisma),
    async (req, res) => {
      const { params: p } = entrees(req, { params: paramsDetail });
      await service.supprimer(membreCourant(res).groupeId, p.activiteId, lecteur(res));
      res.status(204).end();
    },
  );

  return routes;
}
