import type { Connexion, schemaConnexion, schemaInscription } from '@allonzy/shared';
import { useState } from 'react';

import { ErreurClientApi } from '../api';

export type ErreursChamps = Partial<Record<'email' | 'motDePasse' | 'general', string>>;

/**
 * État d'un formulaire e-mail + mot de passe : validation par le schéma partagé,
 * puis envoi ; les erreurs de l'API s'affichent sous le formulaire.
 */
export function useFormulaireIdentifiants(
  schema: typeof schemaConnexion | typeof schemaInscription,
  envoyer: (valeurs: Connexion) => Promise<void>,
  messageErreur: (erreur: ErreurClientApi) => string = (e) => e.message,
) {
  const [email, setEmail] = useState('');
  const [motDePasse, setMotDePasse] = useState('');
  const [erreurs, setErreurs] = useState<ErreursChamps>({});
  const [envoi, setEnvoi] = useState(false);

  async function valider() {
    const resultat = schema.safeParse({ email, motDePasse });
    if (!resultat.success) {
      const parChamp: ErreursChamps = {};
      for (const probleme of resultat.error.issues) {
        const champ = probleme.path[0];
        if ((champ === 'email' || champ === 'motDePasse') && !parChamp[champ]) {
          parChamp[champ] = probleme.message;
        }
      }
      setErreurs(parChamp);
      return;
    }
    setErreurs({});
    setEnvoi(true);
    try {
      await envoyer(resultat.data);
    } catch (err) {
      setErreurs({
        general:
          err instanceof ErreurClientApi
            ? messageErreur(err)
            : 'Une erreur est survenue. Réessaie.',
      });
      setEnvoi(false);
    }
  }

  return { email, setEmail, motDePasse, setMotDePasse, erreurs, envoi, valider };
}
