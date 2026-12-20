import { Readable } from 'node:stream';
import { randomBytes } from 'node:crypto';

import { describe, expect, it } from 'vitest';

import { lireZip, morceler } from '../test/lire-zip';
import { ecrireZip, type EntreeZip, tailleZip } from './zip';

/** Contenu livré en plusieurs morceaux, comme un flux lu sur Garage. */
function entree(nom: string, contenu: Buffer, date = new Date('2026-12-20T14:31:08Z')): EntreeZip {
  return {
    nom,
    taille: contenu.length,
    date,
    contenu: () => Promise.resolve(Readable.from(morceler(contenu, 1000))),
  };
}

async function produire(entrees: EntreeZip[]): Promise<Buffer> {
  const morceaux: Uint8Array[] = [];
  await ecrireZip(entrees, (m) => {
    morceaux.push(m);
    return Promise.resolve();
  });
  return Buffer.concat(morceaux);
}

describe('ecrireZip', () => {
  it('produit une archive lisible, de la taille annoncée, avec les fichiers intacts', async () => {
    const a = randomBytes(4321);
    const b = randomBytes(10);
    const entrees = [entree('allonzy-2026-12-20-001.jpg', a), entree('été-002.png', b)];
    const archive = await produire(entrees);
    expect(archive.length).toBe(tailleZip(entrees));
    const fichiers = lireZip(archive);
    expect(fichiers.map((f) => f.nom)).toEqual(['allonzy-2026-12-20-001.jpg', 'été-002.png']);
    expect(fichiers[0]?.contenu.equals(a)).toBe(true);
    expect(fichiers[1]?.contenu.equals(b)).toBe(true);
    expect(fichiers[0]?.date.toISOString()).toBe('2026-12-20T14:31:08.000Z');
  });

  it('lève une erreur si un fichier n’a pas la taille annoncée', async () => {
    const trop = { ...entree('a.jpg', randomBytes(20)), taille: 10 };
    const pasAssez = { ...entree('b.jpg', randomBytes(5)), taille: 10 };
    await expect(produire([trop])).rejects.toThrow(/Taille inattendue/);
    await expect(produire([pasAssez])).rejects.toThrow(/Taille inattendue/);
  });
});
