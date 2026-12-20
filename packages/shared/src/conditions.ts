// Conditions d'utilisation (T15.8) : texte unique, version acceptée et date enregistrées par l'API.
import { z } from 'zod';

import type { SectionPolitique } from './donnees-personnelles';

/** Adresse publique des conditions (page servie par l'API, hors de /api/v1 ; donnée aux stores). */
export const CHEMIN_CONDITIONS = '/conditions';

/**
 * Conditions d'utilisation, affichées par l'app et par la page publique.
 * Changer le texte : augmenter `version` et changer `misAJourLe` ; chaque utilisateur devra
 * alors accepter la nouvelle version à sa prochaine ouverture de l'app.
 */
export const CONDITIONS_UTILISATION = {
  version: 1,
  misAJourLe: '2026-12-20',
  sections: [
    {
      titre: 'Objet',
      paragraphes: [
        'Allonzy est une application gratuite d’organisation de voyages entre amis : groupes, dépenses partagées, messagerie et photos. Ces conditions fixent les règles d’usage de l’app ; en créant ton compte, tu les acceptes.',
      ],
    },
    {
      titre: 'Ton compte',
      paragraphes: [
        'Tu crées ton compte avec ton adresse e-mail, ou avec ton compte Google ou Apple. Tu dois avoir au moins 15 ans, donner des informations exactes et garder ton mot de passe pour toi : ce qui est fait depuis ton compte est sous ta responsabilité.',
        'Un compte est personnel : un seul compte par personne, sans te faire passer pour quelqu’un d’autre.',
      ],
    },
    {
      titre: 'Les contenus que tu partages',
      paragraphes: [
        'Tes messages, tes dépenses, tes photos et ton profil restent à toi. Tu autorises seulement Allonzy à les conserver et à les montrer aux membres des groupes où tu les partages, le temps nécessaire au fonctionnement de l’app.',
        'Tu ne publies que des contenus que tu as le droit de partager : pas de contenu illégal, haineux, violent, à caractère sexuel, ni de photo d’une personne qui ne l’accepte pas. Respecte les autres membres de tes groupes.',
      ],
    },
    {
      titre: 'Modération',
      paragraphes: [
        'L’administrateur d’un groupe peut en retirer un membre. Si un contenu ou un comportement enfreint ces conditions ou la loi, l’équipe d’Allonzy peut le supprimer et suspendre ou fermer le compte concerné, après t’en avoir informé quand c’est possible.',
        'Pour signaler un contenu ou un utilisateur, écris à l’équipe d’Allonzy à l’adresse de contact indiquée sur la fiche de l’app dans l’App Store ou Google Play.',
      ],
    },
    {
      titre: 'Responsabilité',
      paragraphes: [
        'Allonzy est développée par une petite équipe étudiante et fournie telle quelle, sans garantie de disponibilité. Les soldes et remboursements calculés sont une aide : les échanges d’argent se font entre les membres, sous leur responsabilité. Allonzy ne répond pas des contenus publiés par les utilisateurs.',
      ],
    },
    {
      titre: 'Résiliation',
      paragraphes: [
        'Tu peux supprimer ton compte à tout moment depuis l’écran « Mon profil » ; la politique de confidentialité dit ce qui est effacé et ce qui reste dans tes groupes. L’équipe d’Allonzy peut fermer un compte qui enfreint ces conditions.',
      ],
    },
    {
      titre: 'Changements',
      paragraphes: [
        'Si ces conditions changent, l’app te montre la nouvelle version et te demande de l’accepter avant de continuer. Elles sont régies par le droit français.',
      ],
    },
  ],
} as const satisfies { version: number; misAJourLe: string; sections: readonly SectionPolitique[] };

/**
 * Corps de POST /profil/conditions : la version que l'utilisateur a lue et acceptée. Une autre
 * version que celle en vigueur est refusée (409 `CODE_CONDITIONS_PERIMEES`).
 */
export const schemaAcceptationConditions = z.strictObject({
  version: z.number().int().positive(),
});

export type AcceptationConditions = z.input<typeof schemaAcceptationConditions>;

/**
 * Code d'erreur (403) : l'utilisateur connecté n'a pas accepté la version en vigueur ; toute
 * route hors de /auth et /profil le renvoie jusqu'à l'acceptation.
 */
export const CODE_CONDITIONS_A_ACCEPTER = 'CONDITIONS_A_ACCEPTER';

/** Code d'erreur (409) : la version acceptée n'est plus celle en vigueur (app à mettre à jour). */
export const CODE_CONDITIONS_PERIMEES = 'CONDITIONS_PERIMEES';
