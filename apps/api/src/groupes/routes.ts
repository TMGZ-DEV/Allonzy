import {
  schemaAjoutMembre,
  schemaCreationGroupe,
  schemaIdentifiant,
  schemaTransfertAdmin,
} from '@allonzy/shared';
import { Router } from 'express';
import { z } from 'zod';

import { exigerAuthentification, limiteur, QUINZE_MINUTES, utilisateurId } from '../auth/routes';
import type { JetonsAcces } from '../auth/jetons';
import type { PrismaClient } from '../base';
import { exigerAdmin, exigerMembre, membreCourant } from './acces';
import { entrees } from '../validation';
import type { ServiceGroupes } from './service';

export interface LimitesGroupes {
  /** Groupes créés par IP et par quart d'heure : freine la création en masse. */
  creationParIp: number;
  /**
   * Ajouts de membres par IP et par quart d'heure : freine la recherche de pseudos au hasard.
   * Les retraits, les départs et les transferts du rôle d'administrateur ont chacun leur propre
   * compteur, avec la même limite.
   */
  ajoutMembreParIp: number;
  /** Ajouts de membres par compte et par jour : une rotation d'IP ne lève pas cette limite. */
  ajoutMembreParCompte: number;
}

export const LIMITES_GROUPES: LimitesGroupes = {
  creationParIp: 20,
  ajoutMembreParIp: 30,
  ajoutMembreParCompte: 100,
};

const UN_JOUR = 24 * 60 * 60 * 1000;

/** Routes des groupes de l'utilisateur connecté (montées sous /groupes). */
export function routesGroupes(
  service: ServiceGroupes,
  prisma: PrismaClient,
  jetonsAcces: JetonsAcces,
  limites: LimitesGroupes = LIMITES_GROUPES,
): Router {
  const routes = Router();
  routes.use(exigerAuthentification(jetonsAcces));

  // « Mes groupes » : seulement ceux dont l'utilisateur connecté est membre actif.
  routes.get('/', async (_req, res) => {
    res.json(await service.listerMesGroupes(utilisateurId(res)));
  });

  routes.post('/', limiteur(QUINZE_MINUTES, limites.creationParIp), async (req, res) => {
    const { corps } = entrees(req, { corps: schemaCreationGroupe });
    res.status(201).json(await service.creer(utilisateurId(res), corps));
  });

  // Ajout d'un compte existant par son pseudo, réservé à l'administrateur.
  routes.post(
    '/:groupeId/membres',
    limiteur(QUINZE_MINUTES, limites.ajoutMembreParIp),
    limiteur(UN_JOUR, limites.ajoutMembreParCompte, {
      keyGenerator: (_req, res) => `compte:${utilisateurId(res)}`,
    }),
    exigerAdmin(prisma),
    async (req, res) => {
      const { corps } = entrees(req, {
        params: z.strictObject({ groupeId: schemaIdentifiant }),
        corps: schemaAjoutMembre,
      });
      res.status(201).json(await service.ajouterMembre(membreCourant(res).groupeId, corps.pseudo));
    },
  );

  // Retrait logique d'un membre, réservé à l'administrateur (T02.3).
  routes.delete(
    '/:groupeId/membres/:utilisateurId',
    limiteur(QUINZE_MINUTES, limites.ajoutMembreParIp),
    exigerAdmin(prisma),
    async (req, res) => {
      const { params } = entrees(req, {
        params: z.strictObject({ groupeId: schemaIdentifiant, utilisateurId: schemaIdentifiant }),
      });
      const admin = membreCourant(res);
      await service.retirerMembre(admin.groupeId, utilisateurId(res), params.utilisateurId);
      res.status(204).end();
    },
  );

  // Transfert du rôle d'administrateur à un autre membre actif (T02.7).
  routes.post(
    '/:groupeId/admin',
    limiteur(QUINZE_MINUTES, limites.ajoutMembreParIp),
    exigerAdmin(prisma),
    async (req, res) => {
      const { corps } = entrees(req, {
        params: z.strictObject({ groupeId: schemaIdentifiant }),
        corps: schemaTransfertAdmin,
      });
      const admin = membreCourant(res);
      await service.transfererAdmin(admin.groupeId, utilisateurId(res), corps.utilisateurId);
      res.status(204).end();
    },
  );

  // Départ de l'utilisateur connecté (T02.6) ; s'il est le dernier, le groupe est supprimé.
  routes.post(
    '/:groupeId/quitter',
    limiteur(QUINZE_MINUTES, limites.ajoutMembreParIp),
    exigerMembre(prisma),
    async (req, res) => {
      entrees(req, { params: z.strictObject({ groupeId: schemaIdentifiant }) });
      await service.quitter(membreCourant(res).groupeId, utilisateurId(res));
      res.status(204).end();
    },
  );

  // Membres actifs, visibles par tout membre actif du groupe.
  routes.get('/:groupeId/membres', exigerMembre(prisma), async (req, res) => {
    entrees(req, { params: z.strictObject({ groupeId: schemaIdentifiant }) });
    res.json(await service.listerMembres(membreCourant(res).groupeId));
  });

  return routes;
}
