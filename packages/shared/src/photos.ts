// Contrat des photos entre l'API et l'application mobile.
// Le téléphone réduit et convertit chaque photo en JPEG avant l'envoi (HEIC compris, voir T07.10) ;
// l'API n'accepte donc que JPEG et PNG.
import { z } from 'zod';

export const TYPES_PHOTO = ['image/jpeg', 'image/png'] as const;
export type TypePhoto = (typeof TYPES_PHOTO)[number];

/** Taille maximale d'une photo envoyée : 5 Mo (une photo réduite pèse environ 300 Ko). */
export const PHOTO_TAILLE_MAX = 5 * 1024 * 1024;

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
