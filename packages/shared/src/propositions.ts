// Propositions d'activité d'un groupe (T05.1, T05.2) : contrat entre l'API et l'application mobile.
import { z } from 'zod';

import { type Position, positionAvecLieu, positionFacultative } from './carte';
import { sansCaractereNul } from './formats';

export const TITRE_PROPOSITION_MAX = 80;
export const DESCRIPTION_PROPOSITION_MAX = 1000;
export const LIEU_PROPOSITION_MAX = 120;

/** Texte facultatif : espaces de début et de fin retirés ; vide ou absent, il devient null. */
const texteFacultatif = (max: number) =>
  z
    .string('Texte attendu')
    .trim()
    .max(max, `${String(max)} caractères au plus`)
    .refine(sansCaractereNul, 'Caractère non autorisé')
    .nullish()
    .transform((texte) => (texte === '' ? null : (texte ?? null)));

/** Corps de POST /groupes/:groupeId/propositions : titre obligatoire, description et lieu facultatifs. */
export const schemaCreationProposition = z
  .strictObject({
    titre: z
      .string('Donne un titre à la proposition')
      .trim()
      .min(1, 'Donne un titre à la proposition')
      .max(TITRE_PROPOSITION_MAX, `${String(TITRE_PROPOSITION_MAX)} caractères au plus`)
      .refine(sansCaractereNul, 'Caractère non autorisé'),
    description: texteFacultatif(DESCRIPTION_PROPOSITION_MAX),
    lieu: texteFacultatif(LIEU_PROPOSITION_MAX),
    /** Point choisi sur la carte (US21) ; il exige un lieu. */
    position: positionFacultative,
  })
  .refine(...positionAvecLieu);
export type CreationProposition = z.input<typeof schemaCreationProposition>;

/** Proposition d'activité vue par un membre du groupe. `creeLe` : instant UTC ISO 8601. */
export interface Proposition {
  id: string;
  titre: string;
  description: string | null;
  lieu: string | null;
  /** Point exact choisi sur la carte ; null : lieu tapé à la main ou absent. */
  position: Position | null;
  /** Auteur ; compte supprimé : son pseudo devient « Ancien membre ». */
  auteur: { utilisateurId: string; pseudo: string };
  creeLe: string;
  /** Vrai si le lecteur peut la supprimer : il en est l'auteur ou administre le groupe (T05.2). */
  peutSupprimer: boolean;
}

/** Réponse de GET /groupes/:groupeId/propositions : la plus récente d'abord. */
export interface ListePropositions {
  propositions: Proposition[];
}
