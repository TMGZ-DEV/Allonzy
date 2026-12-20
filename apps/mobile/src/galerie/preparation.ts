// Préparation des photos de la galerie (T07.1) : contrôle de la sélection, puis conversion en JPEG.
import { PHOTO_TAILLE_MAX, PHOTOS_PAR_ENVOI } from '@allonzy/shared';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import type { ImagePickerAsset } from 'expo-image-picker';

/** Photo écartée avant ou pendant l'envoi, avec la raison à montrer. */
export interface Refus {
  nom: string;
  message: string;
}

const TYPES_ACCEPTES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/heic',
  'image/heif',
]);
const EXTENSIONS: Record<string, string> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  heic: 'image/heic',
  heif: 'image/heif',
};

export const MESSAGE_TROP_DE_PHOTOS = `Choisis ${String(PHOTOS_PAR_ENVOI)} photos au plus par envoi.`;
export const MESSAGE_FORMAT = 'format non accepté (JPG, PNG ou HEIC seulement).';
export const MESSAGE_TAILLE = `photo de plus de ${String(PHOTO_TAILLE_MAX / 1024 / 1024)} Mo.`;

/** Nom à montrer pour une photo : celui du fichier, sinon son rang dans la sélection. */
export function nomPhoto(photo: ImagePickerAsset, rang: number): string {
  return photo.fileName ?? `Photo ${String(rang + 1)}`;
}

function typeAnnonce(photo: ImagePickerAsset): string | undefined {
  if (photo.mimeType) return photo.mimeType.toLowerCase();
  const extension = /\.([a-z0-9]+)$/i.exec(photo.fileName ?? photo.uri)?.[1]?.toLowerCase();
  return extension ? EXTENSIONS[extension] : undefined;
}

/**
 * Trie la sélection : JPG, PNG ou HEIC de 10 Mo au plus. Plus de 10 photos : rien n'est retenu,
 * `erreur` le dit. L'API revérifie le type réel et la taille du fichier envoyé.
 */
export function trierSelection(photos: ImagePickerAsset[]): {
  acceptees: { photo: ImagePickerAsset; nom: string }[];
  refus: Refus[];
  erreur?: string;
} {
  if (photos.length > PHOTOS_PAR_ENVOI) {
    return { acceptees: [], refus: [], erreur: MESSAGE_TROP_DE_PHOTOS };
  }
  const acceptees: { photo: ImagePickerAsset; nom: string }[] = [];
  const refus: Refus[] = [];
  photos.forEach((photo, rang) => {
    const nom = nomPhoto(photo, rang);
    const type = typeAnnonce(photo);
    if (photo.type !== 'image' || !type || !TYPES_ACCEPTES.has(type)) {
      refus.push({ nom, message: MESSAGE_FORMAT });
    } else if (photo.fileSize !== undefined && photo.fileSize > PHOTO_TAILLE_MAX) {
      refus.push({ nom, message: MESSAGE_TAILLE });
    } else {
      acceptees.push({ photo, nom });
    }
  });
  return { acceptees, refus };
}

/**
 * Ré-encode la photo en JPEG : convertit le HEIC (et le PNG) et retire les métadonnées, dont la
 * position GPS. La réduction de taille viendra avec T07.10.
 */
export async function convertirEnJpeg(uri: string): Promise<string> {
  const image = await ImageManipulator.manipulate(uri).renderAsync();
  const resultat = await image.saveAsync({ format: SaveFormat.JPEG, compress: 0.9 });
  return resultat.uri;
}

/** Lit le fichier local converti, pour l'envoyer tel quel au stockage. */
export async function lireFichier(uri: string): Promise<Blob> {
  const reponse = await fetch(uri);
  return reponse.blob();
}
