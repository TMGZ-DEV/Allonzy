import {
  schemaEnvoiMessage,
  schemaIdentifiant,
  schemaLectureMessages,
  schemaVoteSondage,
} from '@allonzy/shared';
import { Router } from 'express';
import { z } from 'zod';

import { exigerAuthentification, limiteur, QUINZE_MINUTES, utilisateurId } from '../auth/routes';
import type { JetonsAcces } from '../auth/jetons';
import type { PrismaClient } from '../base';
import { exigerMembre, membreCourant } from '../groupes/acces';
import { entrees } from '../validation';
import type { ServiceMessages } from './service';

/** Messages envoyés par IP et par quart d'heure : une conversation animée, pas un script. */
export const MESSAGES_PAR_IP = 600;
/** Pages d'historique lues par IP et par quart d'heure : remonter loin reste fluide, pas un aspirateur. */
export const LECTURES_PAR_IP = 1800;

const params = z.strictObject({ groupeId: schemaIdentifiant });
const paramsMessage = z.strictObject({ groupeId: schemaIdentifiant, messageId: schemaIdentifiant });

/** Messagerie d'un groupe, réservée à ses membres actifs (montée à la racine de l'API). */
export function routesMessages(
  service: ServiceMessages,
  prisma: PrismaClient,
  jetonsAcces: JetonsAcces,
  messagesParIp = MESSAGES_PAR_IP,
): Router {
  const routes = Router();
  const chemin = '/groupes/:groupeId/messages';

  routes.post(
    chemin,
    exigerAuthentification(jetonsAcces),
    limiteur(QUINZE_MINUTES, messagesParIp),
    exigerMembre(prisma),
    async (req, res) => {
      const { corps } = entrees(req, { params, corps: schemaEnvoiMessage });
      res
        .status(201)
        .json(await service.envoyer(membreCourant(res).groupeId, utilisateurId(res), corps));
    },
  );

  routes.get(
    chemin,
    exigerAuthentification(jetonsAcces),
    limiteur(QUINZE_MINUTES, LECTURES_PAR_IP),
    exigerMembre(prisma),
    async (req, res) => {
      const { requete } = entrees(req, { params, requete: schemaLectureMessages });
      res.json(await service.lister(membreCourant(res).groupeId, requete.avant));
    },
  );

  // Vote à un sondage (T03.4) : compté avec les envois, un vote est une écriture.
  routes.put(
    `${chemin}/:messageId/vote`,
    exigerAuthentification(jetonsAcces),
    limiteur(QUINZE_MINUTES, messagesParIp),
    exigerMembre(prisma),
    async (req, res) => {
      const { params: p, corps } = entrees(req, {
        params: paramsMessage,
        corps: schemaVoteSondage,
      });
      res.json(
        await service.voter(
          membreCourant(res).groupeId,
          utilisateurId(res),
          p.messageId,
          corps.optionId,
        ),
      );
    },
  );

  // Retrait d'un message par son auteur (T03.3) : compté avec les envois, c'est une écriture.
  routes.delete(
    `${chemin}/:messageId`,
    exigerAuthentification(jetonsAcces),
    limiteur(QUINZE_MINUTES, messagesParIp),
    exigerMembre(prisma),
    async (req, res) => {
      const { params: p } = entrees(req, { params: paramsMessage });
      await service.supprimer(membreCourant(res).groupeId, utilisateurId(res), p.messageId);
      res.status(204).end();
    },
  );

  return routes;
}
