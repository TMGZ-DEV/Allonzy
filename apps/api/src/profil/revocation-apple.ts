import type { RevocateurApple, VerificateurApple } from '../auth/apple';
import type { ServiceAuth } from '../auth/service';
import { ErreurApi } from '../erreurs';
import type { PreuveApple } from './service';

/**
 * Révocation Apple de la suppression du compte (T15.7) : vérifie le jeton d'une connexion Apple
 * fraîche, puis révoque l'accès chez Apple si cette identité est bien reliée au compte.
 */
export function revocationApple(
  verificateur: Pick<VerificateurApple, 'verifier'>,
  auth: Pick<ServiceAuth, 'revoquerApple'>,
  revocateur: RevocateurApple,
) {
  return async (utilisateurId: string, preuve: PreuveApple): Promise<void> => {
    const identite = await verificateur.verifier(preuve.jetonIdentite);
    if (!identite) {
      throw new ErreurApi(401, 'JETON_APPLE_INVALIDE', 'Reconnecte-toi avec Apple pour confirmer.');
    }
    await auth.revoquerApple(utilisateurId, identite, preuve.codeAutorisation, revocateur);
  };
}
