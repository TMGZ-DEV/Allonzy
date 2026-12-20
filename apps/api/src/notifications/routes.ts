import {
  schemaEnregistrementAppareil,
  schemaIdentifiant,
  schemaReglageNotifications,
} from '@allonzy/shared';
import { Router } from 'express';
import { z } from 'zod';

import { exigerAuthentification, limiteur, QUINZE_MINUTES, utilisateurId } from '../auth/routes';
import type { JetonsAcces } from '../auth/jetons';
import type { PrismaClient } from '../base';
import { exigerMembre, membreCourant } from '../groupes/acces';
import { entrees } from '../validation';
import type { ServiceNotifications } from './service';

/** Écritures par IP et par quart d'heure : une par démarrage de l'app et par réglage suffit. */
export const ECRITURES_NOTIFICATIONS_PAR_IP = 60;

const params = z.strictObject({ groupeId: schemaIdentifiant });

/**
 * Notifications push (T11.0), montées à la racine de l'API : le téléphone du compte connecté,
 * et le réglage du membre courant pour un groupe dont il est membre actif.
 */
export function routesNotifications(
  service: ServiceNotifications,
  prisma: PrismaClient,
  jetonsAcces: JetonsAcces,
  ecrituresParIp = ECRITURES_NOTIFICATIONS_PAR_IP,
): Router {
  const routes = Router();
  const auth = exigerAuthentification(jetonsAcces);
  const limite = limiteur(QUINZE_MINUTES, ecrituresParIp);

  routes.put('/notifications/appareil', auth, limite, async (req, res) => {
    const { jeton } = entrees(req, { corps: schemaEnregistrementAppareil }).corps;
    await service.enregistrerAppareil(utilisateurId(res), jeton);
    res.status(204).end();
  });

  routes.get('/groupes/:groupeId/notifications', auth, exigerMembre(prisma), async (req, res) => {
    entrees(req, { params });
    res.json(await service.lireReglage(membreCourant(res).id));
  });

  routes.put(
    '/groupes/:groupeId/notifications',
    auth,
    limite,
    exigerMembre(prisma),
    async (req, res) => {
      const { coupees } = entrees(req, { params, corps: schemaReglageNotifications }).corps;
      res.json(await service.modifierReglage(membreCourant(res).id, coupees));
    },
  );

  return routes;
}
