// Contrôle des conditions d'utilisation (T15.8) côté API : sans la version en vigueur acceptée,
// un utilisateur connecté n'accède à aucune route montée après ce contrôle (groupes, dépenses,
// messages, invitations). /auth et /profil, montés avant, restent ouverts : accepter les
// conditions, exporter ses données et supprimer son compte doivent rester possibles.
import { CODE_CONDITIONS_A_ACCEPTER, CONDITIONS_UTILISATION } from '@allonzy/shared';
import type { RequestHandler } from 'express';

import type { JetonsAcces } from '../auth/jetons';
import type { PrismaClient } from '../base';
import { ErreurApi } from '../erreurs';

export function exigerConditions(prisma: PrismaClient, jetonsAcces: JetonsAcces): RequestHandler {
  return (req, _res, next) => {
    const [schema, jeton] = (req.headers.authorization ?? '').split(' ');
    // Sans jeton valide, rien à contrôler ici : chaque route répond elle-même 401.
    if (schema !== 'Bearer' || !jeton) {
      next();
      return;
    }
    jetonsAcces
      .verifier(jeton)
      .then(async (id) => {
        if (!id) return;
        const compte = await prisma.utilisateur.findFirst({
          where: { id, supprimeLe: null },
          select: { conditionsVersion: true },
        });
        // Compte supprimé : la route répondra 401 avec le reste de la session.
        if (compte && compte.conditionsVersion !== CONDITIONS_UTILISATION.version) {
          throw new ErreurApi(
            403,
            CODE_CONDITIONS_A_ACCEPTER,
            'Accepte les conditions d’utilisation pour continuer.',
          );
        }
      })
      .then(() => {
        next();
      }, next);
  };
}
