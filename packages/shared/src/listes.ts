// Liste commune d'un groupe (T06.3) : contrat entre l'API et l'application mobile.

/**
 * Réponse de GET /groupes/:groupeId/liste : la liste commune du groupe, la même pour tous ses
 * membres. `creeLe` : instant UTC ISO 8601. Ses éléments arrivent avec T06.1 (#28).
 */
export interface ListeCommune {
  id: string;
  groupeId: string;
  creeLe: string;
}
