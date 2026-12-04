import { schemaCodeInvitation, schemaIdentifiant, type Invitation } from '@allonzy/shared';
import { Router } from 'express';
import { z } from 'zod';

import { exigerAuthentification, limiteur, QUINZE_MINUTES, utilisateurId } from '../auth/routes';
import type { JetonsAcces } from '../auth/jetons';
import type { PrismaClient } from '../base';
import { exigerAdmin, membreCourant } from '../groupes/acces';
import { entrees } from '../validation';
import type { ServiceInvitations } from './service';

export interface LimitesInvitations {
  /** Liens créés par IP et par quart d'heure. */
  generationParIp: number;
  /** Essais d'acceptation par IP et par quart d'heure : freine l'essai de codes au hasard. */
  acceptationParIp: number;
}

export const LIMITES_INVITATIONS: LimitesInvitations = {
  generationParIp: 20,
  acceptationParIp: 30,
};

/** Routes des invitations (montées à la racine de /api/v1). */
export function routesInvitations(
  service: ServiceInvitations,
  prisma: PrismaClient,
  jetonsAcces: JetonsAcces,
  limites: LimitesInvitations = LIMITES_INVITATIONS,
): Router {
  const routes = Router();

  // Nouveau lien (7 jours), réservé à l'administrateur ; l'ancien lien est invalidé.
  routes.post(
    '/groupes/:groupeId/invitation',
    exigerAuthentification(jetonsAcces),
    limiteur(QUINZE_MINUTES, limites.generationParIp),
    exigerAdmin(prisma),
    async (req, res) => {
      entrees(req, { params: z.strictObject({ groupeId: schemaIdentifiant }) });
      const invitation: Invitation = await service.generer(
        membreCourant(res).groupeId,
        utilisateurId(res),
      );
      res.status(201).json(invitation);
    },
  );

  // Rejoindre le groupe du lien : le code seul ouvre l'accès, jamais un identifiant de groupe du client.
  routes.post(
    '/invitations/:code/accepter',
    exigerAuthentification(jetonsAcces),
    limiteur(QUINZE_MINUTES, limites.acceptationParIp),
    async (req, res) => {
      const { params } = entrees(req, { params: z.strictObject({ code: schemaCodeInvitation }) });
      res.json(await service.accepter(params.code, utilisateurId(res)));
    },
  );

  return routes;
}
