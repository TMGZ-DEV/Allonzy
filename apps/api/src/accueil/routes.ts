import { schemaIdentifiant, schemaMotGroupe, schemaVuGroupe } from '@allonzy/shared';
import { type Request, type Response, Router } from 'express';
import { z } from 'zod';

import { exigerAuthentification, limiteur, QUINZE_MINUTES, utilisateurId } from '../auth/routes';
import type { JetonsAcces } from '../auth/jetons';
import type { PrismaClient } from '../base';
import { exigerMembre, membreCourant } from '../groupes/acces';
import { entrees } from '../validation';
import type { ServiceAccueil } from './service';

/** Changements du mot par compte et par quart d'heure : large pour s'amuser, freine un script. */
export const MOTS_PAR_COMPTE = 60;
/** « Vu » par compte et par quart d'heure : un par message reçu dans une conversation animée. */
export const VUS_PAR_COMPTE = 1200;

const params = z.strictObject({ groupeId: schemaIdentifiant });

/** Accueil d'un groupe, réservé à ses membres actifs (monté à la racine de l'API). */
export function routesAccueil(
  service: ServiceAccueil,
  prisma: PrismaClient,
  jetonsAcces: JetonsAcces,
  motsParCompte = MOTS_PAR_COMPTE,
): Router {
  const routes = Router();
  const parCompte = (_req: Request, res: Response) => `compte:${utilisateurId(res)}`;

  routes.get(
    '/groupes/:groupeId/accueil',
    exigerAuthentification(jetonsAcces),
    exigerMembre(prisma),
    async (req, res) => {
      entrees(req, { params });
      res.json(await service.lire(membreCourant(res).id, utilisateurId(res)));
    },
  );

  routes.put(
    '/groupes/:groupeId/vu',
    exigerAuthentification(jetonsAcces),
    limiteur(QUINZE_MINUTES, VUS_PAR_COMPTE, { keyGenerator: parCompte }),
    exigerMembre(prisma),
    async (req, res) => {
      const { corps } = entrees(req, { params, corps: schemaVuGroupe });
      await service.marquerVu(membreCourant(res).id, corps.quoi);
      res.status(204).end();
    },
  );

  // Tout membre actif peut changer le mot du groupe, vu par tous. L'accueil à jour est rendu :
  // l'app l'affiche sans attendre le temps réel.
  routes.put(
    '/groupes/:groupeId/mot',
    exigerAuthentification(jetonsAcces),
    limiteur(QUINZE_MINUTES, motsParCompte, { keyGenerator: parCompte }),
    exigerMembre(prisma),
    async (req, res) => {
      const { corps } = entrees(req, { params, corps: schemaMotGroupe });
      const membre = membreCourant(res);
      await service.changerMot(membre.groupeId, corps.mot);
      res.json(await service.lire(membre.id, utilisateurId(res)));
    },
  );

  return routes;
}
