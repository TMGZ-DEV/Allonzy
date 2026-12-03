import type { Request } from 'express';
import { z } from 'zod';

import { ErreurApi } from './erreurs';

/** Valide une entrée avec un schéma partagé ; refus en 400 avec le premier message, sans écho de la valeur. */
export function valider<S extends z.ZodType>(schema: S, entree: unknown): z.infer<S> {
  const resultat = schema.safeParse(entree);
  if (resultat.success) return resultat.data;
  const premier = resultat.error.issues[0];
  const champ = premier?.path.join('.');
  const message = premier ? `${champ ? `${champ} : ` : ''}${premier.message}` : 'Entrée invalide.';
  throw new ErreurApi(400, 'ENTREE_INVALIDE', message);
}

/** Aucune clé admise : une entrée que la route n'attend pas est refusée, pas ignorée. */
const vide = z.strictObject({});

type Schema = z.ZodType;
type Sortie<S> = S extends Schema ? z.infer<S> : Record<string, never>;

/**
 * Seule porte d'entrée des données d'une requête : corps, paramètres de chemin et
 * paramètres de requête sont validés par Zod. Une partie sans schéma doit être vide
 * (corps absent ou `{}`), sinon 400.
 */
export function entrees<
  C extends Schema | undefined = undefined,
  P extends Schema | undefined = undefined,
  Q extends Schema | undefined = undefined,
>(
  req: Request,
  {
    corps: schemaCorps,
    params: schemaParams,
    requete: schemaRequete,
  }: { corps?: C; params?: P; requete?: Q } = {},
): { corps: Sortie<C>; params: Sortie<P>; requete: Sortie<Q> } {
  /* eslint-disable no-restricted-syntax -- lecture brute autorisée ici seulement */
  const corps: unknown = req.body ?? {};
  const { params, query } = req;
  /* eslint-enable no-restricted-syntax */
  return {
    corps: valider(schemaCorps ?? vide, corps) as Sortie<C>,
    params: valider(schemaParams ?? vide, { ...params }) as Sortie<P>,
    requete: valider(schemaRequete ?? vide, { ...query }) as Sortie<Q>,
  };
}
