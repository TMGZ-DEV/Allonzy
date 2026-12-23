// Contrat des photos entre l'API et l'application mobile.
// Le téléphone réduit et convertit chaque photo en JPEG avant l'envoi (HEIC compris, T07.10) ;
// l'API n'accepte donc que JPEG et PNG.
import { z } from 'zod';

import { schemaIdentifiant } from './formats';

export const TYPES_PHOTO = ['image/jpeg', 'image/png'] as const;
export type TypePhoto = (typeof TYPES_PHOTO)[number];

/** Taille maximale d'une photo envoyée : 10 Mo (T07.1 ; une photo réduite par T07.10 pèse environ 300 Ko). */
export const PHOTO_TAILLE_MAX = 10 * 1024 * 1024;
/** Taille maximale d'une miniature (JPEG de 300 px de large, environ 30 Ko ; T07.10). */
export const MINIATURE_TAILLE_MAX = 1024 * 1024;
/** Largeur maximale d'une photo réduite par le téléphone avant l'envoi (T07.10). */
export const PHOTO_LARGEUR_MAX = 1600;
/** Largeur d'une miniature (T07.10). */
export const MINIATURE_LARGEUR = 300;
/** Photos au plus par envoi dans la galerie (T07.1). */
export const PHOTOS_PAR_ENVOI = 10;
/** Photos au plus dans la galerie d'un groupe : borne le stockage occupé par un groupe. */
export const PHOTOS_GROUPE_MAX = 1000;
/** Photos les plus récentes renvoyées par la galerie. */
export const PHOTOS_GALERIE_MAX = 500;

/** Ce que le mobile annonce avant l'envoi ; l'URL présignée n'accepte que ce type et cette taille exacte. */
export const schemaDemandeEnvoiPhoto = z.strictObject({
  type: z.enum(TYPES_PHOTO),
  taille: z.number().int().min(1).max(PHOTO_TAILLE_MAX),
});
export type DemandeEnvoiPhoto = z.infer<typeof schemaDemandeEnvoiPhoto>;

/** URL présignée renvoyée au mobile, à utiliser avant `expireLe`. */
export interface UrlPhoto {
  url: string;
  expireLe: string;
}

/** Envoi : `PUT url` avec les en-têtes `Content-Type` et `Content-Length` annoncés. */
export interface EnvoiPhoto extends UrlPhoto {
  cle: string;
}

/** Photo de la galerie annoncée, avec la taille de sa miniature JPEG (T07.10). */
export const schemaDemandeEnvoiPhotoGalerie = schemaDemandeEnvoiPhoto.extend({
  tailleMiniature: z.number().int().min(1).max(MINIATURE_TAILLE_MAX),
});
export type DemandeEnvoiPhotoGalerie = z.infer<typeof schemaDemandeEnvoiPhotoGalerie>;

/** Corps de POST /groupes/:groupeId/photos/envois : de 1 à 10 photos annoncées (T07.1). */
export const schemaDemandeEnvoisGalerie = z.strictObject({
  photos: z.array(schemaDemandeEnvoiPhotoGalerie).min(1).max(PHOTOS_PAR_ENVOI),
});
export type DemandeEnvoisGalerie = z.infer<typeof schemaDemandeEnvoisGalerie>;

/** Envoi d'une photo de la galerie : la photo, puis sa miniature (toujours en JPEG, T07.10). */
export interface EnvoiPhotoGalerie extends EnvoiPhoto {
  miniature: EnvoiPhoto;
}

/** Réponse de POST /groupes/:groupeId/photos/envois : une URL d'envoi par photo, dans l'ordre. */
export interface EnvoisGalerie {
  envois: EnvoiPhotoGalerie[];
}

/**
 * Corps de POST /groupes/:groupeId/photos : clés d'envoi de la photo et de sa miniature à valider,
 * une fois les deux fichiers déposés.
 */
export const schemaAjoutPhotoGalerie = z
  .strictObject({
    cle: z.string().min(1).max(200),
    cleMiniature: z.string().min(1).max(200),
  })
  .refine((ajout) => ajout.cle !== ajout.cleMiniature, {
    message: 'La miniature doit avoir sa propre clé d’envoi.',
    path: ['cleMiniature'],
  });
export type AjoutPhotoGalerie = z.infer<typeof schemaAjoutPhotoGalerie>;

/**
 * Photo de la galerie, avec son URL de lecture de courte durée. `creeLe` : date d'ajout, instant
 * UTC ISO 8601. Auteur : seulement son identifiant et son pseudo (T07.2) ; compte supprimé, ses
 * photos sont effacées avec lui.
 */
export interface PhotoGalerie extends UrlPhoto {
  /** Miniature pour les listes et la grille (T07.10) ; photo ajoutée avant T07.10 : la photo elle-même. */
  miniature: UrlPhoto;
  id: string;
  creeLe: string;
  auteur: { utilisateurId: string; pseudo: string };
}

/** Critères de tri de la galerie (T07.7) : date d'ajout, ou pseudo de l'auteur. */
export const TRIS_GALERIE = ['date', 'auteur'] as const;
export type CritereTriGalerie = (typeof TRIS_GALERIE)[number];

/** Ordre du tri : `desc` (plus récentes d'abord, ou Z à A), `asc` (plus anciennes d'abord, ou A à Z). */
export const ORDRES_TRI = ['desc', 'asc'] as const;
export type OrdreTri = (typeof ORDRES_TRI)[number];

/**
 * Paramètres `tri` et `ordre` de GET /groupes/:groupeId/photos (T07.7), facultatifs : par défaut,
 * la plus récente d'abord. Tri par auteur : ses photos restent groupées, les plus récentes d'abord.
 */
export const schemaTriGalerie = z.strictObject({
  tri: z.enum(TRIS_GALERIE).default('date'),
  ordre: z.enum(ORDRES_TRI).default('desc'),
});
export type TriGalerie = z.output<typeof schemaTriGalerie>;

/** Réponse de GET /groupes/:groupeId/photos : les photos du groupe, dans l'ordre demandé. */
export interface Galerie {
  photos: PhotoGalerie[];
  /**
   * Photos aimées par le demandeur (T07.8), la dernière aimée en premier. À part de `photos`, qui
   * est bornée : une photo ancienne reste dans ses favoris.
   */
  aimees: PhotoGalerie[];
}

/** Photos au plus par téléchargement (T07.5) : l'archive reste sous 1 Go (10 Mo par photo). */
export const PHOTOS_TELECHARGEMENT_MAX = 100;

/**
 * Paramètre `ids` de GET /groupes/:groupeId/photos/telechargement (T07.5) : identifiants des photos
 * séparés par des virgules, sans doublon. Une photo : le fichier d'origine ; plusieurs : une archive ZIP.
 */
export const schemaDemandeTelechargement = z.strictObject({
  ids: z
    .string()
    .max(PHOTOS_TELECHARGEMENT_MAX * 37)
    .transform((liste) => liste.toLowerCase().split(','))
    .pipe(
      z
        .array(schemaIdentifiant)
        .min(1)
        .max(PHOTOS_TELECHARGEMENT_MAX)
        .refine((ids) => new Set(ids).size === ids.length, 'Photo en double.'),
    ),
});
export type DemandeTelechargement = z.infer<typeof schemaDemandeTelechargement>;

/** Photos au plus par suppression (T07.6) : deux effacements sur le stockage par photo. */
export const PHOTOS_SUPPRESSION_MAX = 100;

/**
 * Corps de POST /groupes/:groupeId/photos/suppression (T07.6) : photos du groupe à supprimer, sans
 * doublon. Chacune doit avoir été ajoutée par le demandeur, sauf pour l'administrateur du groupe.
 */
export const schemaSuppressionPhotos = z.strictObject({
  ids: z
    .array(schemaIdentifiant)
    .min(1)
    .max(PHOTOS_SUPPRESSION_MAX)
    .refine((ids) => new Set(ids).size === ids.length, 'Photo en double.'),
});
export type SuppressionPhotos = z.infer<typeof schemaSuppressionPhotos>;

/** Réponse de la suppression (T07.6) : nombre de photos retirées de la galerie. */
export interface PhotosSupprimees {
  supprimees: number;
}
