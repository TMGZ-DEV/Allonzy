import {
  schemaAjoutPhotoGalerie,
  schemaDemandeEnvoisGalerie,
  schemaIdentifiant,
} from '@allonzy/shared';
import { Router } from 'express';
import { z } from 'zod';

import { exigerAuthentification, limiteur, QUINZE_MINUTES, utilisateurId } from '../auth/routes';
import type { JetonsAcces } from '../auth/jetons';
import type { PrismaClient } from '../base';
import { exigerMembre, membreCourant } from '../groupes/acces';
import { entrees } from '../validation';
import type { ServiceGalerie } from './service';

/**
 * Écritures par IP et par quart d'heure : un envoi de 10 photos coûte 11 requêtes (URL, puis une
 * validation par photo) ; assez pour une trentaine d'envois, freine un script.
 */
export const ECRITURES_GALERIE_PAR_IP = 300;

const params = z.strictObject({ groupeId: schemaIdentifiant });

/** Galerie photo d'un groupe, réservée à ses membres actifs (montée à la racine de l'API). */
export function routesGalerie(
  service: ServiceGalerie,
  prisma: PrismaClient,
  jetonsAcces: JetonsAcces,
  ecrituresParIp = ECRITURES_GALERIE_PAR_IP,
): Router {
  const routes = Router();

  routes.get(
    '/groupes/:groupeId/photos',
    exigerAuthentification(jetonsAcces),
    exigerMembre(prisma),
    async (req, res) => {
      entrees(req, { params });
      res.json(await service.galerie(membreCourant(res).groupeId));
    },
  );

  routes.post(
    '/groupes/:groupeId/photos/envois',
    exigerAuthentification(jetonsAcces),
    limiteur(QUINZE_MINUTES, ecrituresParIp),
    exigerMembre(prisma),
    async (req, res) => {
      const { corps } = entrees(req, { params, corps: schemaDemandeEnvoisGalerie });
      res.status(201).json(await service.preparerEnvois(membreCourant(res).groupeId, corps));
    },
  );

  routes.post(
    '/groupes/:groupeId/photos',
    exigerAuthentification(jetonsAcces),
    limiteur(QUINZE_MINUTES, ecrituresParIp),
    exigerMembre(prisma),
    async (req, res) => {
      const { corps } = entrees(req, { params, corps: schemaAjoutPhotoGalerie });
      const photo = await service.ajouter(membreCourant(res).groupeId, utilisateurId(res), corps);
      res.status(201).json(photo);
    },
  );

  return routes;
}
