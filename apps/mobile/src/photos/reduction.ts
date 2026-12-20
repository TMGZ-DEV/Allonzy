// Réduction des photos sur le téléphone avant l'envoi (T07.10), pour la galerie (T07.1) et la
// messagerie (T03.5) : une photo de ~2,8 Mo part à ~300 Ko, avec une miniature de ~30 Ko.
import { MINIATURE_LARGEUR, PHOTO_LARGEUR_MAX } from '@allonzy/shared';
import { ImageManipulator, type ImageRef, SaveFormat } from 'expo-image-manipulator';

/** Qualité JPEG de la photo et de sa miniature. */
export const QUALITE_JPEG = 0.75;

/** Fichiers JPEG locaux prêts à l'envoi. */
export interface PhotoReduite {
  photo: string;
  miniature: string;
}

/** Ré-encode l'image en JPEG, réduite à `largeur` si elle est plus large (jamais agrandie). */
async function enregistrer(image: ImageRef, largeur: number): Promise<string> {
  if (image.width <= largeur) {
    return (await image.saveAsync({ format: SaveFormat.JPEG, compress: QUALITE_JPEG })).uri;
  }
  const reduite = await ImageManipulator.manipulate(image).resize({ width: largeur }).renderAsync();
  try {
    return (await reduite.saveAsync({ format: SaveFormat.JPEG, compress: QUALITE_JPEG })).uri;
  } finally {
    reduite.release();
  }
}

/**
 * Réduit la photo à 1600 px de large au plus et crée sa miniature de 300 px, toutes deux en JPEG
 * qualité 75 %. Le décodage applique l'orientation de la photo (HEIC et PNG compris) ; le JPEG
 * écrit ne garde aucune métadonnée, donc ni la position GPS ni la balise d'orientation.
 */
export async function reduirePhoto(uri: string): Promise<PhotoReduite> {
  const originale = await ImageManipulator.manipulate(uri).renderAsync();
  try {
    return {
      photo: await enregistrer(originale, PHOTO_LARGEUR_MAX),
      miniature: await enregistrer(originale, MINIATURE_LARGEUR),
    };
  } finally {
    originale.release();
  }
}
