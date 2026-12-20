import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';

import { type ExportDonnees, NOM_FICHIER_EXPORT } from '@allonzy/shared';

/**
 * Export de mes données (T15.7) : écrit le fichier JSON dans le cache de l'app (remplacé à chaque
 * export, effaçable par le système) puis l'ouvre dans la feuille de partage du téléphone
 * (Fichiers, Drive, e-mail…).
 */
export async function partagerExport(donnees: ExportDonnees): Promise<void> {
  if (!(await Sharing.isAvailableAsync())) {
    throw new Error('partage indisponible sur cet appareil');
  }
  const fichier = new File(Paths.cache, NOM_FICHIER_EXPORT);
  fichier.create({ overwrite: true });
  await fichier.write(JSON.stringify(donnees, null, 2));
  await Sharing.shareAsync(fichier.uri, {
    mimeType: 'application/json',
    UTI: 'public.json',
    dialogTitle: 'Mes données Allonzy',
  });
}
