import {
  schemaAjoutDisponibilite,
  schemaDemandeCreneaux,
  schemaIdentifiant,
} from '@allonzy/shared';
import { Router } from 'express';
import { z } from 'zod';

import { exigerAuthentification, limiteur, QUINZE_MINUTES, utilisateurId } from '../auth/routes';
import type { JetonsAcces } from '../auth/jetons';
import type { PrismaClient } from '../base';
import { exigerMembre, membreCourant } from '../groupes/acces';
import { entrees } from '../validation';
import type { ServiceDisponibilites } from './service';

/** Écritures par IP et par quart d'heure, compteur propre à chaque route (ajout, retrait) : large pour un usage normal, freine un script. */
export const ECRITURES_DISPONIBILITE_PAR_IP = 60;

const params = z.strictObject({ groupeId: schemaIdentifiant });
const paramsDetail = z.strictObject({
  groupeId: schemaIdentifiant,
  disponibiliteId: schemaIdentifiant,
});

/** Disponibilités des membres d'un groupe (ajout, liste, meilleurs créneaux, retrait), réservées à ses membres actifs (monté à la racine de l'API). */
export function routesDisponibilites(
  service: ServiceDisponibilites,
  prisma: PrismaClient,
  jetonsAcces: JetonsAcces,
  ecrituresParIp = ECRITURES_DISPONIBILITE_PAR_IP,
): Router {
  const routes = Router();
  const chemin = '/groupes/:groupeId/disponibilites';

  routes.post(
    chemin,
    exigerAuthentification(jetonsAcces),
    limiteur(QUINZE_MINUTES, ecrituresParIp),
    exigerMembre(prisma),
    async (req, res) => {
      const { corps } = entrees(req, { params, corps: schemaAjoutDisponibilite });
      res
        .status(201)
        .json(await service.ajouter(membreCourant(res).groupeId, utilisateurId(res), corps));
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

  routes.get(
    `${chemin}/creneaux`,
    exigerAuthentification(jetonsAcces),
    exigerMembre(prisma),
    async (req, res) => {
      const { requete } = entrees(req, { params, requete: schemaDemandeCreneaux });
      res.json(await service.creneaux(membreCourant(res).groupeId, requete.dureeMin));
    },
  );

  routes.delete(
    `${chemin}/:disponibiliteId`,
    exigerAuthentification(jetonsAcces),
    limiteur(QUINZE_MINUTES, ecrituresParIp),
    exigerMembre(prisma),
    async (req, res) => {
      const { params: p } = entrees(req, { params: paramsDetail });
      await service.retirer(membreCourant(res).groupeId, p.disponibiliteId, utilisateurId(res));
      res.status(204).end();
    },
  );

  return routes;
}
