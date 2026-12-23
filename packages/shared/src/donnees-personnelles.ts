// Données personnelles (T15.7) : politique de confidentialité, export et suppression du compte.
// Liste des données et durées de conservation : docs/decisions/2026-12-20-donnees-personnelles.md
import { z } from 'zod';

/** Adresse publique de la politique (page servie par l'API, hors de /api/v1 ; exigée par les stores). */
export const CHEMIN_CONFIDENTIALITE = '/confidentialite';

export interface SectionPolitique {
  titre: string;
  paragraphes: readonly string[];
}

/**
 * Politique de confidentialité, texte unique affiché par l'app et par la page publique.
 * Changer le texte : changer aussi `version` et `misAJourLe`.
 */
export const POLITIQUE_CONFIDENTIALITE = {
  version: 11,
  misAJourLe: '2026-12-23',
  sections: [
    {
      titre: 'Qui sommes-nous ?',
      paragraphes: [
        'Allonzy est une application d’organisation de voyages entre amis, développée par une petite équipe étudiante. Nous ne vendons pas tes données, n’affichons pas de publicité et ne faisons aucun pistage publicitaire.',
      ],
    },
    {
      titre: 'Les données que nous gardons',
      paragraphes: [
        'Ton compte : ton adresse e-mail, ton mot de passe (seulement sous forme chiffrée irréversible) ou l’identifiant de ton compte Google ou Apple, ton pseudo, et si tu les donnes ton prénom, ta bio et tes centres d’intérêts.',
        'Tes voyages : les groupes que tu as créés ou rejoints, tes dépenses et tes parts, tes messages, tes propositions d’activité et les lieux que tu choisis sur la carte, les photos que tu ajoutes aux galeries, ainsi que les photos que tu aimes et ta liste personnelle, que tu es seul à voir.',
        'Technique : des sessions de connexion (jetons à durée limitée), l’identifiant de notification de ton téléphone si tu acceptes les notifications (retiré à la déconnexion et à la suppression du compte) et des journaux d’erreurs sans contenu personnel, pour corriger les plantages.',
      ],
    },
    {
      titre: 'Pourquoi',
      paragraphes: [
        'Uniquement pour faire fonctionner l’app : te connecter, partager tes voyages avec les membres de tes groupes et calculer qui doit quoi. Les membres d’un groupe voient ton pseudo, ton prénom, ta bio, tes dépenses, tes messages et tes photos dans ce groupe.',
      ],
    },
    {
      titre: 'Combien de temps',
      paragraphes: [
        'Tant que ton compte existe. Les sessions expirent au bout de 30 jours sans utilisation, les liens envoyés par e-mail au bout de 30 minutes (mot de passe oublié) ou de 24 heures (vérification de l’adresse), et les rapports de plantage sont effacés au bout de 30 jours.',
        'Quand tu supprimes ton compte, ton e-mail, ton mot de passe, ton prénom, ta bio, tes centres d’intérêts, tes photos, ta liste personnelle et tes connexions Google et Apple sont effacés tout de suite. Tes dépenses et tes messages restent dans tes groupes sous le nom « Ancien membre », pour que les comptes des autres restent justes. Les sauvegardes de la base, gardées 14 jours, contiennent encore tes données pendant ce délai.',
      ],
    },
    {
      titre: 'Où',
      paragraphes: [
        'Sur nos serveurs, dans l’Union européenne. Les e-mails passent par un service d’envoi et les rapports de plantage par un service de suivi d’erreurs, eux aussi hébergés dans l’Union européenne.',
        'Pour la carte des activités et le choix d’un lieu, le texte des lieux, tes recherches et les points que tu touches sur la carte sont envoyés, sans ton nom ni ton e-mail, au service de recherche d’adresses d’OpenStreetMap (fondation britannique), la position des lieux des activités du calendrier est envoyée, sans ton nom ni ton e-mail, au service d’itinéraires d’OpenStreetMap Allemagne (FOSSGIS e.V.) pour estimer les trajets, et ton téléphone télécharge les fonds de carte chez OpenFreeMap (tiles.openfreemap.org), qui voit alors son adresse IP et la zone affichée. Si tu ouvres un lieu dans Google Maps ou Waze, son adresse ou sa position leur est transmise.',
        'Si tu acceptes les notifications, l’identifiant de notification de ton téléphone, un identifiant technique du groupe et le texte affiché (nom du groupe et, pour une dépense qui te concerne, son titre, son montant et ta part) passent par le service Expo puis par Apple ou Google, qui peuvent les traiter hors de l’Union européenne. Le contenu des messages n’y figure jamais. Tu peux couper les notifications groupe par groupe, ou toutes dans les réglages du téléphone.',
      ],
    },
    {
      titre: 'Tes droits',
      paragraphes: [
        'Depuis l’écran « Mon profil », tu peux modifier ton profil, exporter toutes tes données dans un fichier et supprimer ton compte.',
        'Si tu t’es connecté avec Apple, la suppression faite depuis un iPhone révoque aussi l’accès d’Allonzy à ton identifiant Apple ; depuis Android, retire-le dans les réglages de ton identifiant Apple. Avec Google, Allonzy ne garde aucun accès à ton compte ; tu peux retirer l’app de la liste des connexions dans les réglages de ton compte Google.',
        'Pour toute question ou pour exercer tes droits (accès, rectification, effacement, portabilité), écris à l’équipe d’Allonzy à l’adresse de contact indiquée sur la fiche de l’app dans l’App Store ou Google Play. Tu peux aussi saisir la CNIL.',
      ],
    },
  ],
} as const satisfies { version: number; misAJourLe: string; sections: readonly SectionPolitique[] };

/**
 * Corps facultatif de DELETE /profil. Un compte relié à Apple doit fournir une connexion Apple
 * fraîche (`apple`) pour que l'accès soit révoqué chez Apple, ou `sansRevocationApple` quand
 * l'appareil ne peut pas se connecter avec Apple (Android) : l'accès reste alors chez Apple,
 * mais le compte est quand même relié à rien et effacé.
 */
export const schemaSuppressionCompte = z
  .strictObject({
    apple: z
      .strictObject({
        jetonIdentite: z.string().min(1).max(4096),
        codeAutorisation: z.string().min(1).max(1024),
      })
      .optional(),
    sansRevocationApple: z.literal(true).optional(),
  })
  .refine((corps) => !(corps.apple && corps.sansRevocationApple), {
    message: 'apple et sansRevocationApple sont exclusifs',
  });

export type SuppressionCompte = z.input<typeof schemaSuppressionCompte>;

/** Code d'erreur (409) : le compte est relié à Apple, la suppression attend une connexion Apple. */
export const CODE_REVOCATION_APPLE_REQUISE = 'REVOCATION_APPLE_REQUISE';

/** Nom du fichier rendu par GET /profil/export. */
export const NOM_FICHIER_EXPORT = 'allonzy-mes-donnees.json';

/** Réponse de GET /profil/export : toutes les données liées au compte connecté (dates en ISO UTC). */
export interface ExportDonnees {
  exporteLe: string;
  compte: {
    id: string;
    email: string | null;
    emailVerifieLe: string | null;
    pseudo: string;
    prenom: string | null;
    bio: string | null;
    centresInteret: string[];
    creeLe: string;
    /** Dernière version acceptée des conditions d'utilisation (T15.8) ; null : jamais acceptées. */
    conditions: { version: number; accepteesLe: string } | null;
    connexions: { fournisseur: 'GOOGLE' | 'APPLE'; creeLe: string }[];
  };
  groupes: {
    id: string;
    nom: string;
    paysCode: string;
    ville: string | null;
    dateDebut: string;
    dateFin: string;
    devise: string;
    role: 'ADMIN' | 'MEMBRE';
    rejointLe: string;
    partiLe: string | null;
  }[];
  /** Dépenses que j'ai payées, créées ou dont j'ai une part. */
  depenses: {
    id: string;
    groupeId: string;
    titre: string;
    montantCentimes: number;
    devise: string;
    date: string;
    payeeParMoi: boolean;
    creeeParMoi: boolean;
    maPartCentimes: number | null;
    creeLe: string;
  }[];
  messages: { id: string; groupeId: string; contenu: string; creeLe: string }[];
  /** Mes votes aux sondages (T03.4) : le sondage, l'option choisie et la date du dernier choix. */
  votes: { messageId: string; groupeId: string; option: string; modifieLe: string }[];
  /** Mes propositions d'activité (T05.1). */
  propositions: {
    id: string;
    groupeId: string;
    titre: string;
    description: string | null;
    lieu: string | null;
    /** Point choisi sur la carte (US21). */
    latitude: number | null;
    longitude: number | null;
    creeLe: string;
  }[];
  /** Les activités que j'ai ajoutées aux calendriers (T08.1). */
  activites: {
    id: string;
    groupeId: string;
    titre: string;
    date: string;
    heure: string;
    lieu: string | null;
    /** Point choisi sur la carte (US21). */
    latitude: number | null;
    longitude: number | null;
    description: string | null;
    creeLe: string;
  }[];
  /** Les photos que j'ai ajoutées aux galeries (T07.1), sans le fichier lui-même. */
  photos: { id: string; groupeId: string; creeLe: string }[];
  /** Les photos que j'ai aimées (T07.8), avec la date de mon « j'aime ». */
  photosAimees: { photoId: string; groupeId: string; creeLe: string }[];
  /** Mes disponibilités dans les groupes (T09.1) : jours AAAA-MM-JJ, bornes incluses. */
  disponibilites: { id: string; groupeId: string; debut: string; fin: string; creeLe: string }[];
  /** Les remboursements effectués (T04.7) que j'ai faits ou reçus. */
  remboursements: {
    id: string;
    groupeId: string;
    montantCentimes: number;
    devise: string;
    faitParMoi: boolean;
    creeLe: string;
  }[];
  /** Ma liste personnelle (T06.4). */
  listePersonnelle: { id: string; libelle: string; fait: boolean; creeLe: string }[];
}
