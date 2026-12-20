// Lecteur d'archive ZIP minimal pour les tests : part du répertoire central, comme un vrai
// décompresseur, et vérifie le CRC de chaque fichier.
import { crc32 } from 'node:zlib';

export interface FichierZip {
  nom: string;
  contenu: Buffer;
  date: Date;
}

export function lireZip(archive: Buffer): FichierZip[] {
  const fin = archive.length - 22;
  if (archive.readUInt32LE(fin) !== 0x06054b50) throw new Error('Fin de répertoire absente.');
  const nombre = archive.readUInt16LE(fin + 10);
  let position = archive.readUInt32LE(fin + 16);
  const fichiers: FichierZip[] = [];
  for (let i = 0; i < nombre; i += 1) {
    if (archive.readUInt32LE(position) !== 0x02014b50) throw new Error('Fiche centrale invalide.');
    const methode = archive.readUInt16LE(position + 10);
    const heure = archive.readUInt16LE(position + 12);
    const jour = archive.readUInt16LE(position + 14);
    const crc = archive.readUInt32LE(position + 16);
    const taille = archive.readUInt32LE(position + 20);
    const longueurNom = archive.readUInt16LE(position + 28);
    const debutLocal = archive.readUInt32LE(position + 42);
    const nom = archive.toString('utf8', position + 46, position + 46 + longueurNom);
    if (methode !== 0) throw new Error('Méthode inattendue.');
    if (archive.readUInt32LE(debutLocal) !== 0x04034b50) throw new Error('En-tête local invalide.');
    const debut = debutLocal + 30 + archive.readUInt16LE(debutLocal + 26);
    const contenu = archive.subarray(debut, debut + taille);
    if (crc32(contenu) !== crc) throw new Error(`CRC faux pour ${nom}.`);
    if (archive.readUInt32LE(debut + taille) !== 0x08074b50) throw new Error('Descripteur absent.');
    const date = new Date(
      Date.UTC(
        (jour >> 9) + 1980,
        ((jour >> 5) & 0xf) - 1,
        jour & 0x1f,
        heure >> 11,
        (heure >> 5) & 0x3f,
        (heure & 0x1f) * 2,
      ),
    );
    fichiers.push({ nom, contenu: Buffer.from(contenu), date });
    position += 46 + longueurNom;
  }
  return fichiers;
}

/** Découpe un contenu en morceaux, comme un flux lu sur Garage. */
export function morceler(contenu: Buffer, taille: number): Buffer[] {
  const morceaux: Buffer[] = [];
  for (let i = 0; i < contenu.length; i += taille) morceaux.push(contenu.subarray(i, i + taille));
  return morceaux;
}
