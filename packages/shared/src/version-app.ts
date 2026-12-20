// Mise à jour obligatoire (T16.3) : l'app envoie sa version, l'API peut exiger une version minimale.
import { z } from 'zod';

/** En-tête envoyé par l'app à chaque requête : sa version native (`version` d'app.json). */
export const ENTETE_VERSION_APP = 'X-Allonzy-Version';

/** Code d'erreur (statut 426) quand la version de l'app est trop ancienne : l'app bloque l'écran. */
export const CODE_MISE_A_JOUR_REQUISE = 'MISE_A_JOUR_REQUISE';

/** Version au format `majeure.mineure.correctif` (ex. 0.1.0), sans préfixe ni suffixe. */
export const schemaVersionApp = z
  .string()
  .regex(/^(0|[1-9]\d{0,5})\.(0|[1-9]\d{0,5})\.(0|[1-9]\d{0,5})$/, 'version invalide (ex. 1.2.3)');

/** Négatif si `a` est plus ancienne que `b`, 0 si égales, positif sinon (versions déjà validées). */
export function comparerVersions(a: string, b: string): number {
  const pa = a.split('.').map(Number);
  const pb = b.split('.').map(Number);
  for (let i = 0; i < 3; i += 1) {
    const ecart = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (ecart !== 0) return ecart;
  }
  return 0;
}
