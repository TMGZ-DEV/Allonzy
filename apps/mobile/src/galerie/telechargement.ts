import { Directory, File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';

/** Requête de téléchargement préparée par le client de l'API (adresse et en-têtes signés). */
export interface RequeteTelechargement {
  url: string;
  entetes: Record<string, string>;
}

/**
 * Télécharge les photos sélectionnées (T07.5) dans le cache de l'app, puis ouvre la feuille de
 * partage du téléphone : « Enregistrer l'image », Fichiers, Drive… Une photo arrive telle qu'elle
 * a été envoyée, plusieurs dans une archive ZIP. `surProgression` reçoit une fraction de 0 à 1.
 */
export async function telechargerEtPartager(
  { url, entetes }: RequeteTelechargement,
  surProgression: (fraction: number) => void,
): Promise<void> {
  if (!(await Sharing.isAvailableAsync())) {
    throw new Error('Le téléchargement est indisponible sur cet appareil.');
  }
  // Un seul téléchargement gardé : le précédent (jusqu'à 1 Go) est effacé avant le suivant.
  const dossier = new Directory(Paths.cache, 'telechargements');
  if (dossier.exists) dossier.delete();
  dossier.create({ intermediates: true, idempotent: true });
  let fichier: File;
  try {
    // Nom du fichier donné par l'API (Content-Disposition).
    fichier = await File.downloadFileAsync(url, dossier, {
      headers: entetes,
      idempotent: true,
      onProgress: ({ bytesWritten, totalBytes }) => {
        if (totalBytes > 0) surProgression(Math.min(bytesWritten / totalBytes, 1));
      },
    });
  } catch {
    throw new Error('Le téléchargement a échoué. Vérifie ta connexion et réessaie.');
  }
  await Sharing.shareAsync(fichier.uri, {
    mimeType: fichier.type || undefined,
    dialogTitle: 'Photos Allonzy',
  });
}
