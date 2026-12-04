import { schemaIdentifiant } from '@allonzy/shared';
import type { RequestHandler, Response } from 'express';

import { utilisateurId } from '../auth/routes';
import { type PrismaClient, RoleMembre } from '../base';
import { ErreurApi } from '../erreurs';
import { valider } from '../validation';

/** Adhésion active de l'utilisateur connecté au groupe de la route. */
export interface MembreCourant {
  id: string;
  groupeId: string;
  role: RoleMembre;
}

function accesRefuse(): ErreurApi {
  // Même réponse que le groupe existe ou non : rien n'est révélé à un non-membre.
  return new ErreurApi(403, 'ACCES_REFUSE', 'Tu n’as pas accès à ce groupe.');
}

/** Adhésion active (`partiLe` nul, compte non supprimé) d'un utilisateur à un groupe, ou null. */
export function trouverAdhesion(
  prisma: PrismaClient,
  groupeId: string,
  utilisateurId: string,
): Promise<MembreCourant | null> {
  return prisma.membre.findFirst({
    where: { groupeId, utilisateurId, partiLe: null, utilisateur: { supprimeLe: null } },
    select: { id: true, groupeId: true, role: true },
  });
}

/**
 * Exige que l'utilisateur connecté soit membre actif (`partiLe` nul, compte non supprimé)
 * du groupe `:groupeId`. À placer après `exigerAuthentification`. Avec `admin`, exige
 * en plus le rôle d'administrateur. Les routes filtrent ensuite leurs requêtes par
 * `membreCourant(res).groupeId`, jamais par un identifiant venu du client.
 */
export function exigerMembre(
  prisma: PrismaClient,
  { admin = false }: { admin?: boolean } = {},
): RequestHandler {
  return (req, res, next) => {
    /* eslint-disable no-restricted-syntax -- seul :groupeId est lu, validé ci-dessous */
    if (!('groupeId' in req.params)) throw new Error('exigerMembre exige une route avec :groupeId');
    const groupeId = valider(schemaIdentifiant, req.params.groupeId);
    /* eslint-enable no-restricted-syntax */
    trouverAdhesion(prisma, groupeId, utilisateurId(res))
      .then((membre) => {
        if (!membre) throw accesRefuse();
        if (admin && membre.role !== RoleMembre.ADMIN) {
          throw new ErreurApi(
            403,
            'ADMIN_REQUIS',
            'Seul l’administrateur du groupe peut faire cette action.',
          );
        }
        res.locals.membre = membre;
        next();
      })
      .catch(next);
  };
}

/** Raccourci de `exigerMembre(prisma, { admin: true })`. */
export function exigerAdmin(prisma: PrismaClient): RequestHandler {
  return exigerMembre(prisma, { admin: true });
}

/** Adhésion posée par `exigerMembre` ; erreur de programmation si le middleware manque. */
export function membreCourant(res: Response): MembreCourant {
  const membre = res.locals.membre as MembreCourant | undefined;
  if (!membre) throw new Error('exigerMembre absent de cette route');
  return membre;
}
