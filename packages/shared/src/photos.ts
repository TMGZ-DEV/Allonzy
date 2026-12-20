// Contrat des photos entre l'API et l'application mobile.
// Le téléphone réduit et convertit chaque photo en JPEG avant l'envoi (HEIC compris, voir T07.10) ;
// l'API n'accepte donc que JPEG et PNG.
import { z } from 'zod';

import { schemaIdentifiant } from './formats';

export const TYPES_PHOTO = ['image/jpeg', 'image/png'] as const;
export type TypePhoto = (typeof TYPES_PHOTO)[number];

/** Taille maximale d'une photo envoyée : 10 Mo (T07.1 ; une photo réduite par T07.10 pèse environ 300 Ko). */
export const PHOTO_TAILLE_MAX = 10 * 1024 * 1024;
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

/** Corps de POST /groupes/:groupeId/photos/envois : de 1 à 10 photos annoncées (T07.1). */
export const schemaDemandeEnvoisGalerie = z.strictObject({
  photos: z.array(schemaDemandeEnvoiPhoto).min(1).max(PHOTOS_PAR_ENVOI),
});
export type DemandeEnvoisGalerie = z.infer<typeof schemaDemandeEnvoisGalerie>;

/** Réponse de POST /groupes/:groupeId/photos/envois : une URL d'envoi par photo, dans l'ordre. */
export interface EnvoisGalerie {
  envois: EnvoiPhoto[];
}

/** Corps de POST /groupes/:groupeId/photos : clé d'envoi à valider, une fois le fichier déposé. */
export const schemaAjoutPhotoGalerie = z.strictObject({
  cle: z.string().min(1).max(200),
});
export type AjoutPhotoGalerie = z.infer<typeof schemaAjoutPhotoGalerie>;

/**
 * Photo de la galerie, avec son URL de lecture de courte durée. `creeLe` : date d'ajout, instant
 * UTC ISO 8601. Auteur : seulement son identifiant et son pseudo (T07.2) ; compte supprimé, ses
 * photos sont effacées avec lui.
 */
export interface PhotoGalerie extends UrlPhoto {
  id: string;
  creeLe: string;
  auteur: { utilisateurId: string; pseudo: string };
}

/** Réponse de GET /groupes/:groupeId/photos : les photos du groupe, de la plus récente à la plus ancienne. */
export interface Galerie {
  photos: PhotoGalerie[];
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
