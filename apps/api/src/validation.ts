import type { z } from 'zod';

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
