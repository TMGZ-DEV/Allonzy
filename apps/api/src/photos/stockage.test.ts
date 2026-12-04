import { randomUUID } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseEnv } from 'node:util';

import { PHOTO_TAILLE_MAX } from '@allonzy/shared';
import { describe, expect, it } from 'vitest';

import { chargerConfig } from '../config';
import { ErreurApi } from '../erreurs';
import { configStockage, type ConfigStockage, StockagePhotos, typeReel } from './stockage';

const JPEG = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, ...new Array<number>(60).fill(1)]);
const PNG = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13]);
const TEXTE = new TextEncoder().encode('<script>alert(1)</script>');

const GROUPE = randomUUID();
const AUTRE_GROUPE = randomUUID();

const FACTICE: ConfigStockage = {
  endpoint: 'http://127.0.0.1:1',
  urlPublique: 'https://photos.exemple.test',
  region: 'garage',
  bucket: 'photos',
  accessKeyId: 'GKfactice',
  secretAccessKey: 'secret-factice',
};

async function codeErreur(promesse: Promise<unknown>): Promise<string> {
  const erreur: unknown = await promesse.catch((e: unknown) => e);
  return erreur instanceof ErreurApi ? `${String(erreur.statut)} ${erreur.code}` : String(erreur);
}

describe('typeReel', () => {
  it('reconnaît JPEG et PNG à leurs premiers octets, refuse le reste', () => {
    expect(typeReel(JPEG)).toBe('image/jpeg');
    expect(typeReel(PNG)).toBe('image/png');
    expect(typeReel(TEXTE)).toBeUndefined();
    expect(typeReel(new Uint8Array())).toBeUndefined();
  });
});

describe('configStockage', () => {
  const BASE = {
    NODE_ENV: 'test',
    PORT: '3000',
    DATABASE_URL: 'postgresql://u:p@127.0.0.1:5432/allonzy_test',
    JWT_SECRET: 'x'.repeat(43),
  };
  const S3 = {
    S3_ENDPOINT: 'http://garage:3900',
    S3_BUCKET: 'allonzy-photos',
    S3_ACCESS_KEY_ID: 'GK1',
    S3_SECRET_ACCESS_KEY: 's',
  };

  it('est absente sans variables S3 et complète avec', () => {
    expect(configStockage(chargerConfig(BASE))).toBeUndefined();
    expect(configStockage(chargerConfig({ ...BASE, ...S3 }))).toEqual({
      endpoint: 'http://garage:3900',
      urlPublique: undefined,
      region: 'garage',
      bucket: 'allonzy-photos',
      accessKeyId: 'GK1',
      secretAccessKey: 's',
    });
  });

  it('refuse une configuration S3 partielle sans afficher les valeurs', () => {
    const appel = () =>
      chargerConfig({ ...BASE, S3_ENDPOINT: 'http://garage:3900', S3_BUCKET: 'b' });
    expect(appel).toThrow(/S3_ACCESS_KEY_ID \(manquante\), S3_SECRET_ACCESS_KEY \(manquante\)/);
    expect(() => chargerConfig({ ...BASE, ...S3, S3_ENDPOINT: 'ftp://garage' })).toThrow(
      /S3_ENDPOINT \(invalide\)/,
    );
  });
});

describe('StockagePhotos sans réseau', () => {
  const stockage = new StockagePhotos(FACTICE);

  it("signe une URL d'envoi courte, sur l'adresse publique, limitée au type et à la taille", async () => {
    const envoi = await stockage.preparerEnvoi(GROUPE, { type: 'image/jpeg', taille: 1234 });
    expect(envoi.cle).toMatch(new RegExp(`^groupes/${GROUPE}/[0-9a-f-]{36}\\.jpg$`));
    const url = new URL(envoi.url);
    expect(url.origin).toBe('https://photos.exemple.test');
    expect(url.pathname).toBe(`/photos/${envoi.cle}`);
    expect(url.searchParams.get('X-Amz-Expires')).toBe('300');
    expect(url.searchParams.get('X-Amz-SignedHeaders')).toBe('content-length;content-type;host');
    const ecart = Date.parse(envoi.expireLe) - Date.now();
    expect(ecart).toBeGreaterThan(290_000);
    expect(ecart).toBeLessThanOrEqual(300_000);
  });

  it('génère un nom de fichier différent à chaque envoi', async () => {
    const a = await stockage.preparerEnvoi(GROUPE, { type: 'image/png', taille: 1 });
    const b = await stockage.preparerEnvoi(GROUPE, { type: 'image/png', taille: 1 });
    expect(a.cle).toMatch(/\.png$/);
    expect(a.cle).not.toBe(b.cle);
  });

  it("refuse un identifiant de groupe invalide à l'envoi", async () => {
    await expect(
      stockage.preparerEnvoi('../autre', { type: 'image/png', taille: 1 }),
    ).rejects.toThrow();
  });

  it("ne sert jamais une clé d'un autre groupe ni une clé mal formée", async () => {
    const { cle } = await stockage.preparerEnvoi(AUTRE_GROUPE, { type: 'image/jpeg', taille: 1 });
    expect(await codeErreur(stockage.urlLecture(GROUPE, cle))).toBe('404 NON_TROUVE');
    expect(await codeErreur(stockage.verifierEnvoi(GROUPE, cle))).toBe('404 NON_TROUVE');
    expect(await codeErreur(stockage.supprimer(GROUPE, cle))).toBe('404 NON_TROUVE');
    for (const mauvaise of [
      `groupes/${GROUPE}/../${AUTRE_GROUPE}/x.jpg`,
      `groupes/${GROUPE}/a.gif`,
      '',
    ]) {
      expect(await codeErreur(stockage.urlLecture(GROUPE, mauvaise))).toBe('404 NON_TROUVE');
    }
  });

  it('signe une URL de lecture de 5 minutes pour une clé du groupe', async () => {
    const { cle } = await stockage.preparerEnvoi(GROUPE, { type: 'image/jpeg', taille: 1 });
    const lecture = new URL((await stockage.urlLecture(GROUPE, cle)).url);
    expect(lecture.pathname).toBe(`/photos/${cle}`);
    expect(lecture.searchParams.get('X-Amz-Expires')).toBe('300');
  });
});

// Bucket de test sur le Garage du serveur de développement (TEST_S3_* dans l'environnement ou
// apps/api/.env) ; sans ces variables, ces tests sont sautés.
function configDeTest(): ConfigStockage | undefined {
  const fichier = join(import.meta.dirname, '..', '..', '.env');
  const env = {
    ...(existsSync(fichier) ? parseEnv(readFileSync(fichier, 'utf8')) : {}),
    ...process.env,
  };
  const { TEST_S3_ENDPOINT, TEST_S3_BUCKET, TEST_S3_ACCESS_KEY_ID, TEST_S3_SECRET_ACCESS_KEY } =
    env;
  if (
    !TEST_S3_ENDPOINT ||
    !TEST_S3_BUCKET ||
    !TEST_S3_ACCESS_KEY_ID ||
    !TEST_S3_SECRET_ACCESS_KEY
  ) {
    return undefined;
  }
  if (!TEST_S3_BUCKET.endsWith('-test')) throw new Error('TEST_S3_BUCKET doit finir par -test.');
  return {
    endpoint: TEST_S3_ENDPOINT,
    region: 'garage',
    bucket: TEST_S3_BUCKET,
    accessKeyId: TEST_S3_ACCESS_KEY_ID,
    secretAccessKey: TEST_S3_SECRET_ACCESS_KEY,
  };
}

const garage = configDeTest();

describe.skipIf(!garage)('StockagePhotos sur Garage', () => {
  // Configuration factice si les tests sont sautés : le describe est déclaré mais jamais exécuté.
  const stockage = new StockagePhotos(garage ?? FACTICE);

  const envoyer = (url: string, corps: Uint8Array, type: string) =>
    fetch(url, { method: 'PUT', body: corps, headers: { 'Content-Type': type } });

  it('envoie, vérifie, relit puis supprime une photo', async () => {
    const envoi = await stockage.preparerEnvoi(GROUPE, { type: 'image/jpeg', taille: JPEG.length });
    expect((await envoyer(envoi.url, JPEG, 'image/jpeg')).status).toBe(200);

    expect(await stockage.verifierEnvoi(GROUPE, envoi.cle)).toEqual({
      type: 'image/jpeg',
      taille: JPEG.length,
    });

    const lecture = await fetch((await stockage.urlLecture(GROUPE, envoi.cle)).url);
    expect(lecture.status).toBe(200);
    expect(new Uint8Array(await lecture.arrayBuffer())).toEqual(JPEG);

    await stockage.supprimer(GROUPE, envoi.cle);
    expect(await codeErreur(stockage.verifierEnvoi(GROUPE, envoi.cle))).toBe('404 NON_TROUVE');
  });

  it("le bucket est privé : lecture refusée sans signature ou avec l'URL altérée", async () => {
    const envoi = await stockage.preparerEnvoi(GROUPE, { type: 'image/png', taille: PNG.length });
    await envoyer(envoi.url, PNG, 'image/png');
    const signee = new URL((await stockage.urlLecture(GROUPE, envoi.cle)).url);
    expect((await fetch(`${signee.origin}${signee.pathname}`)).status).toBe(403);
    signee.searchParams.set('X-Amz-Expires', '86400');
    expect((await fetch(signee)).status).toBe(403);
    await stockage.supprimer(GROUPE, envoi.cle);
  });

  it("refuse un envoi d'une autre taille ou d'un autre type que ceux annoncés", async () => {
    const envoi = await stockage.preparerEnvoi(GROUPE, { type: 'image/jpeg', taille: 10 });
    expect((await envoyer(envoi.url, JPEG, 'image/jpeg')).status).toBe(403);
    const envoi2 = await stockage.preparerEnvoi(GROUPE, {
      type: 'image/jpeg',
      taille: JPEG.length,
    });
    expect((await envoyer(envoi2.url, JPEG, 'text/html')).status).toBe(403);
    expect(await codeErreur(stockage.verifierEnvoi(GROUPE, envoi.cle))).toBe('404 NON_TROUVE');
  });

  it('supprime un fichier dont le contenu réel ne correspond pas au type annoncé', async () => {
    const envoi = await stockage.preparerEnvoi(GROUPE, {
      type: 'image/jpeg',
      taille: TEXTE.length,
    });
    expect((await envoyer(envoi.url, TEXTE, 'image/jpeg')).status).toBe(200);
    expect(await codeErreur(stockage.verifierEnvoi(GROUPE, envoi.cle))).toBe('400 PHOTO_INVALIDE');
    expect(await codeErreur(stockage.verifierEnvoi(GROUPE, envoi.cle))).toBe('404 NON_TROUVE');
  });

  it('refuse un PNG envoyé sous une clé JPEG', async () => {
    const envoi = await stockage.preparerEnvoi(GROUPE, { type: 'image/jpeg', taille: PNG.length });
    await envoyer(envoi.url, PNG, 'image/jpeg');
    expect(await codeErreur(stockage.verifierEnvoi(GROUPE, envoi.cle))).toBe('400 PHOTO_INVALIDE');
  });

  it('la taille maximale partagée est de 5 Mo', () => {
    expect(PHOTO_TAILLE_MAX).toBe(5 * 1024 * 1024);
  });
});
