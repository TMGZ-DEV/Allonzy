// Archive ZIP produite en flux, sans compression (JPEG et PNG sont déjà compressés) : l'API n'a
// jamais plus d'un morceau de photo en mémoire. La taille de l'archive est connue d'avance (taille
// des photos enregistrée en base), ce qui permet au mobile d'afficher la progression.
// Format : APPNOTE de PKWARE, sans ZIP64 (archive bornée à 1 Go par PHOTOS_TELECHARGEMENT_MAX).
import { crc32 } from 'node:zlib';

/** Un fichier de l'archive ; `contenu` est lu seulement au moment de l'écrire. */
export interface EntreeZip {
  nom: string;
  taille: number;
  date: Date;
  contenu: () => Promise<AsyncIterable<Uint8Array>>;
}

const VERSION = 20; // 2.0 : dossiers et descripteurs de données
// Bit 3 : CRC et tailles dans le descripteur qui suit les données ; bit 11 : noms en UTF-8.
const DRAPEAUX = 0x0008 | 0x0800;

const longueurNom = (nom: string) => Buffer.byteLength(nom, 'utf8');

/** Taille exacte de l'archive produite par `ecrireZip` pour ces entrées. */
export function tailleZip(entrees: readonly Pick<EntreeZip, 'nom' | 'taille'>[]): number {
  return (
    entrees.reduce((total, e) => total + 30 + 16 + 46 + 2 * longueurNom(e.nom) + e.taille, 0) + 22
  );
}

/** Date et heure au format MS-DOS (heure UTC, précision de 2 secondes). */
function dateDos(date: Date): { heure: number; jour: number } {
  const annee = Math.max(date.getUTCFullYear(), 1980);
  return {
    heure: (date.getUTCHours() << 11) | (date.getUTCMinutes() << 5) | (date.getUTCSeconds() >> 1),
    jour: ((annee - 1980) << 9) | ((date.getUTCMonth() + 1) << 5) | date.getUTCDate(),
  };
}

/**
 * Écrit l'archive morceau par morceau dans `ecrire`, qui attend que le destinataire suive.
 * Lève une erreur si un contenu n'a pas la taille annoncée : l'archive serait corrompue.
 */
export async function ecrireZip(
  entrees: readonly EntreeZip[],
  ecrire: (morceau: Uint8Array) => Promise<void>,
): Promise<void> {
  const central: Buffer[] = [];
  let position = 0;
  const envoyer = async (morceau: Uint8Array) => {
    await ecrire(morceau);
    position += morceau.length;
  };

  for (const entree of entrees) {
    const nom = Buffer.from(entree.nom, 'utf8');
    const { heure, jour } = dateDos(entree.date);
    const debut = position;

    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(VERSION, 4);
    local.writeUInt16LE(DRAPEAUX, 6);
    local.writeUInt16LE(0, 8); // méthode : stocké
    local.writeUInt16LE(heure, 10);
    local.writeUInt16LE(jour, 12);
    // CRC et tailles à zéro : ils suivent dans le descripteur (bit 3).
    local.writeUInt16LE(nom.length, 26);
    await envoyer(Buffer.concat([local, nom]));

    let crc = 0;
    let lus = 0;
    for await (const morceau of await entree.contenu()) {
      lus += morceau.length;
      if (lus > entree.taille) break;
      crc = crc32(morceau, crc);
      await envoyer(morceau);
    }
    if (lus !== entree.taille) {
      throw new Error(`Taille inattendue pour ${entree.nom} : ${String(lus)} octets lus.`);
    }

    const descripteur = Buffer.alloc(16);
    descripteur.writeUInt32LE(0x08074b50, 0);
    descripteur.writeUInt32LE(crc, 4);
    descripteur.writeUInt32LE(entree.taille, 8);
    descripteur.writeUInt32LE(entree.taille, 12);
    await envoyer(descripteur);

    const fiche = Buffer.alloc(46);
    fiche.writeUInt32LE(0x02014b50, 0);
    fiche.writeUInt16LE(VERSION, 4);
    fiche.writeUInt16LE(VERSION, 6);
    fiche.writeUInt16LE(DRAPEAUX, 8);
    fiche.writeUInt16LE(0, 10);
    fiche.writeUInt16LE(heure, 12);
    fiche.writeUInt16LE(jour, 14);
    fiche.writeUInt32LE(crc, 16);
    fiche.writeUInt32LE(entree.taille, 20);
    fiche.writeUInt32LE(entree.taille, 24);
    fiche.writeUInt16LE(nom.length, 28);
    fiche.writeUInt32LE(debut, 42);
    central.push(fiche, nom);
  }

  const debutCentral = position;
  const repertoire = Buffer.concat(central);
  await envoyer(repertoire);

  const fin = Buffer.alloc(22);
  fin.writeUInt32LE(0x06054b50, 0);
  fin.writeUInt16LE(entrees.length, 8);
  fin.writeUInt16LE(entrees.length, 10);
  fin.writeUInt32LE(repertoire.length, 12);
  fin.writeUInt32LE(debutCentral, 16);
  await envoyer(fin);
}
