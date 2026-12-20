import { randomUUID } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseEnv } from 'node:util';

import {
  DeleteObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { MINIATURE_TAILLE_MAX, PHOTO_TAILLE_MAX, schemaDemandeEnvoiPhoto } from '@allonzy/shared';
import { afterAll, describe, expect, it } from 'vitest';

import { chargerConfig } from '../config';
import { ErreurApi } from '../erreurs';
import {
  cleMiniature,
  configStockage,
  type ConfigStockage,
  StockagePhotos,
  typeReel,
} from './stockage';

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
  const nom = () => `${randomUUID()}.jpg`;

  it("signe une URL d'envoi courte, sur l'adresse publique, limitée au type et à la taille", async () => {
    const envoi = await stockage.preparerEnvoi(GROUPE, { type: 'image/jpeg', taille: 1234 });
    expect(envoi.cle).toMatch(new RegExp(`^envois/${GROUPE}/[0-9a-f-]{36}\\.jpg$`));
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

  it('la demande partagée refuse plus de 10 Mo, un type non accepté et les champs inconnus', () => {
    expect(PHOTO_TAILLE_MAX).toBe(10 * 1024 * 1024);
    const valide = { type: 'image/jpeg', taille: PHOTO_TAILLE_MAX };
    expect(schemaDemandeEnvoiPhoto.safeParse(valide).success).toBe(true);
    for (const mauvaise of [
      { ...valide, taille: PHOTO_TAILLE_MAX + 1 },
      { ...valide, taille: 0 },
      { ...valide, type: 'image/heic' },
      { ...valide, cle: 'groupes/x' },
    ]) {
      expect(schemaDemandeEnvoiPhoto.safeParse(mauvaise).success).toBe(false);
    }
  });

  it("ne sert jamais une clé d'un autre groupe, d'un autre dossier ou mal formée", async () => {
    const autre = `groupes/${AUTRE_GROUPE}/${nom()}`;
    expect(await codeErreur(stockage.urlLecture(GROUPE, autre))).toBe('404 NON_TROUVE');
    expect(await codeErreur(stockage.supprimer(GROUPE, autre))).toBe('404 NON_TROUVE');
    expect(await codeErreur(stockage.lire(GROUPE, autre))).toBe('404 NON_TROUVE');
    const envoiAutre = `envois/${AUTRE_GROUPE}/${nom()}`;
    expect(await codeErreur(stockage.validerEnvoi(GROUPE, envoiAutre))).toBe('404 NON_TROUVE');
    // Une clé d'envoi n'est pas lisible, une photo validée n'est pas revalidable.
    expect(await codeErreur(stockage.urlLecture(GROUPE, `envois/${GROUPE}/${nom()}`))).toBe(
      '404 NON_TROUVE',
    );
    expect(await codeErreur(stockage.validerEnvoi(GROUPE, `groupes/${GROUPE}/${nom()}`))).toBe(
      '404 NON_TROUVE',
    );
    for (const mauvaise of [
      `groupes/${GROUPE}/../${AUTRE_GROUPE}/x.jpg`,
      `groupes/${GROUPE}/a.gif`,
      `groupes/${GROUPE}/${'-'.repeat(36)}.jpg`,
      '',
    ]) {
      expect(await codeErreur(stockage.urlLecture(GROUPE, mauvaise))).toBe('404 NON_TROUVE');
    }
  });

  it('range la miniature à côté de la photo, en JPEG (T07.10)', () => {
    const id = randomUUID();
    expect(cleMiniature(`groupes/${GROUPE}/${id}.jpg`)).toBe(`groupes/${GROUPE}/${id}.min.jpg`);
    expect(cleMiniature(`groupes/${GROUPE}/${id}.png`)).toBe(`groupes/${GROUPE}/${id}.min.jpg`);
  });

  it("n'accepte une clé de miniature que sous groupes/, jamais comme envoi ni ailleurs", async () => {
    const miniature = `envois/${GROUPE}/${randomUUID()}.min.jpg`;
    expect(await codeErreur(stockage.validerEnvoi(GROUPE, miniature))).toBe('404 NON_TROUVE');
    expect(await codeErreur(stockage.abandonnerEnvoi(GROUPE, miniature))).toBe('404 NON_TROUVE');
    const photo = `groupes/${GROUPE}/${nom()}`;
    expect(await codeErreur(stockage.validerMiniature(GROUPE, miniature, photo))).toBe(
      '404 NON_TROUVE',
    );
    // Envoi ou photo d'un autre groupe : refusés avant toute lecture du stockage.
    const envoiAutre = `envois/${AUTRE_GROUPE}/${nom()}`;
    expect(await codeErreur(stockage.validerMiniature(GROUPE, envoiAutre, photo))).toBe(
      '404 NON_TROUVE',
    );
    expect(await codeErreur(stockage.abandonnerEnvoi(GROUPE, envoiAutre))).toBe('404 NON_TROUVE');
    const photoAutre = `groupes/${AUTRE_GROUPE}/${nom()}`;
    expect(
      await codeErreur(stockage.validerMiniature(GROUPE, `envois/${GROUPE}/${nom()}`, photoAutre)),
    ).toBe('404 NON_TROUVE');
    // La miniature d'une photo du groupe est lisible, au type JPEG.
    const lecture = new URL((await stockage.urlLecture(GROUPE, cleMiniature(photo))).url);
    expect(lecture.searchParams.get('response-content-type')).toBe('image/jpeg');
  });

  it("n'efface jamais comme photo de profil une clé d'un autre compte ou d'un groupe", async () => {
    for (const cle of [
      `profils/${AUTRE_GROUPE}/${nom()}`,
      `groupes/${GROUPE}/${nom()}`,
      `profils/${GROUPE}/../x.jpg`,
    ]) {
      expect(await codeErreur(stockage.supprimerPhotoProfil(GROUPE, cle))).toBe('404 NON_TROUVE');
    }
  });

  it('signe une URL de lecture de 5 minutes, au type imposé par la clé', async () => {
    const cle = `groupes/${GROUPE}/${nom()}`;
    const lecture = new URL((await stockage.urlLecture(GROUPE, cle)).url);
    expect(lecture.pathname).toBe(`/photos/${cle}`);
    expect(lecture.searchParams.get('X-Amz-Expires')).toBe('300');
    expect(lecture.searchParams.get('response-content-type')).toBe('image/jpeg');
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
  const interne = new S3Client({
    endpoint: (garage ?? FACTICE).endpoint,
    region: 'garage',
    forcePathStyle: true,
    credentials: {
      accessKeyId: (garage ?? FACTICE).accessKeyId,
      secretAccessKey: (garage ?? FACTICE).secretAccessKey,
    },
  });

  // Nettoyage du bucket de test : tout ce que les tests ont déposé pour ce groupe.
  afterAll(async () => {
    for (const dossier of ['envois', 'groupes', 'profils']) {
      const liste = await interne.send(
        new ListObjectsV2Command({ Bucket: garage?.bucket, Prefix: `${dossier}/${GROUPE}/` }),
      );
      for (const objet of liste.Contents ?? []) {
        await interne.send(new DeleteObjectCommand({ Bucket: garage?.bucket, Key: objet.Key }));
      }
    }
  });

  const envoyer = (url: string, corps: Uint8Array, type: string) =>
    fetch(url, { method: 'PUT', body: corps, headers: { 'Content-Type': type } });

  it('envoie, valide, relit puis supprime une photo', async () => {
    const envoi = await stockage.preparerEnvoi(GROUPE, { type: 'image/jpeg', taille: JPEG.length });
    expect((await envoyer(envoi.url, JPEG, 'image/jpeg')).status).toBe(200);

    const photo = await stockage.validerEnvoi(GROUPE, envoi.cle);
    expect(photo).toEqual({
      cle: envoi.cle.replace(/^envois/, 'groupes'),
      type: 'image/jpeg',
      taille: JPEG.length,
    });
    // L'envoi est effacé une fois copié.
    expect(await codeErreur(stockage.validerEnvoi(GROUPE, envoi.cle))).toBe('404 NON_TROUVE');

    const lecture = await fetch((await stockage.urlLecture(GROUPE, photo.cle)).url);
    expect(lecture.status).toBe(200);
    expect(lecture.headers.get('content-type')).toBe('image/jpeg');
    expect(new Uint8Array(await lecture.arrayBuffer())).toEqual(JPEG);

    // Lecture par l'API pour le téléchargement (T07.5) : le fichier d'origine, octet pour octet.
    const morceaux: Uint8Array[] = [];
    for await (const morceau of await stockage.lire(GROUPE, photo.cle)) morceaux.push(morceau);
    expect(new Uint8Array(Buffer.concat(morceaux))).toEqual(JPEG);

    await stockage.supprimer(GROUPE, photo.cle);
    expect((await fetch((await stockage.urlLecture(GROUPE, photo.cle)).url)).status).toBe(404);
    expect(await codeErreur(stockage.lire(GROUPE, photo.cle))).toBe('404 NON_TROUVE');
  });

  it('valide la miniature à côté de la photo et la supprime avec elle (T07.10)', async () => {
    const envoi = await stockage.preparerEnvoi(GROUPE, { type: 'image/png', taille: PNG.length });
    const mini = await stockage.preparerEnvoi(GROUPE, { type: 'image/jpeg', taille: JPEG.length });
    expect((await envoyer(envoi.url, PNG, 'image/png')).status).toBe(200);
    expect((await envoyer(mini.url, JPEG, 'image/jpeg')).status).toBe(200);
    const photo = await stockage.validerEnvoi(GROUPE, envoi.cle);
    await stockage.validerMiniature(GROUPE, mini.cle, photo.cle);
    const cle = cleMiniature(photo.cle);
    const lecture = await fetch((await stockage.urlLecture(GROUPE, cle)).url);
    expect(lecture.status).toBe(200);
    expect(new Uint8Array(await lecture.arrayBuffer())).toEqual(JPEG);
    // L'envoi de la miniature est effacé une fois copié.
    expect(await codeErreur(stockage.validerMiniature(GROUPE, mini.cle, photo.cle))).toBe(
      '404 NON_TROUVE',
    );

    await stockage.supprimer(GROUPE, photo.cle);
    expect((await fetch((await stockage.urlLecture(GROUPE, cle)).url)).status).toBe(404);
  });

  it('refuse et efface une miniature qui n’est pas un JPEG ou dépasse 1 Mo', async () => {
    const photo = `groupes/${GROUPE}/${randomUUID()}.jpg`;
    const png = `envois/${GROUPE}/${randomUUID()}.jpg`;
    await interne.send(new PutObjectCommand({ Bucket: garage?.bucket, Key: png, Body: PNG }));
    expect(await codeErreur(stockage.validerMiniature(GROUPE, png, photo))).toBe(
      '400 PHOTO_INVALIDE',
    );
    const grosse = `envois/${GROUPE}/${randomUUID()}.jpg`;
    const corps = new Uint8Array(MINIATURE_TAILLE_MAX + 1);
    corps.set(JPEG);
    await interne.send(new PutObjectCommand({ Bucket: garage?.bucket, Key: grosse, Body: corps }));
    expect(await codeErreur(stockage.validerMiniature(GROUPE, grosse, photo))).toBe(
      '400 PHOTO_INVALIDE',
    );
    expect(await codeErreur(stockage.validerMiniature(GROUPE, grosse, photo))).toBe(
      '404 NON_TROUVE',
    );
    // Un envoi abandonné est effacé.
    const abandon = `envois/${GROUPE}/${randomUUID()}.jpg`;
    await interne.send(new PutObjectCommand({ Bucket: garage?.bucket, Key: abandon, Body: JPEG }));
    await stockage.abandonnerEnvoi(GROUPE, abandon);
    expect(await codeErreur(stockage.validerEnvoi(GROUPE, abandon))).toBe('404 NON_TROUVE');
  });

  it('efface la photo de profil du compte (suppression du compte)', async () => {
    const cle = `profils/${GROUPE}/${randomUUID()}.jpg`;
    const objet = { Bucket: garage?.bucket, Key: cle };
    await interne.send(new PutObjectCommand({ ...objet, Body: JPEG, ContentType: 'image/jpeg' }));
    await stockage.supprimerPhotoProfil(GROUPE, cle);
    const liste = await interne.send(
      new ListObjectsV2Command({ Bucket: garage?.bucket, Prefix: cle }),
    );
    expect(liste.KeyCount ?? 0).toBe(0);
  });

  it("réutiliser l'URL d'envoi après validation ne touche pas la photo validée", async () => {
    const envoi = await stockage.preparerEnvoi(GROUPE, { type: 'image/jpeg', taille: JPEG.length });
    await envoyer(envoi.url, JPEG, 'image/jpeg');
    const photo = await stockage.validerEnvoi(GROUPE, envoi.cle);

    const autre = Uint8Array.from(JPEG).fill(7, 4);
    expect((await envoyer(envoi.url, autre, 'image/jpeg')).status).toBe(200);
    const lecture = await fetch((await stockage.urlLecture(GROUPE, photo.cle)).url);
    expect(new Uint8Array(await lecture.arrayBuffer())).toEqual(JPEG);
  });

  it("le bucket est privé : lecture refusée sans signature ou avec l'URL altérée", async () => {
    const envoi = await stockage.preparerEnvoi(GROUPE, { type: 'image/png', taille: PNG.length });
    await envoyer(envoi.url, PNG, 'image/png');
    const { cle } = await stockage.validerEnvoi(GROUPE, envoi.cle);
    const signee = new URL((await stockage.urlLecture(GROUPE, cle)).url);
    expect((await fetch(`${signee.origin}${signee.pathname}`)).status).toBe(403);
    signee.searchParams.set('X-Amz-Expires', '86400');
    expect((await fetch(signee)).status).toBe(403);
  });

  it("refuse un envoi d'une autre taille ou d'un autre type que ceux annoncés", async () => {
    const envoi = await stockage.preparerEnvoi(GROUPE, { type: 'image/jpeg', taille: 10 });
    expect((await envoyer(envoi.url, JPEG, 'image/jpeg')).status).toBe(403);
    const envoi2 = await stockage.preparerEnvoi(GROUPE, {
      type: 'image/jpeg',
      taille: JPEG.length,
    });
    expect((await envoyer(envoi2.url, JPEG, 'text/html')).status).toBe(403);
    expect(await codeErreur(stockage.validerEnvoi(GROUPE, envoi.cle))).toBe('404 NON_TROUVE');
  });

  it('efface un fichier dont le contenu réel ne correspond pas au type annoncé', async () => {
    const envoi = await stockage.preparerEnvoi(GROUPE, {
      type: 'image/jpeg',
      taille: TEXTE.length,
    });
    expect((await envoyer(envoi.url, TEXTE, 'image/jpeg')).status).toBe(200);
    expect(await codeErreur(stockage.validerEnvoi(GROUPE, envoi.cle))).toBe('400 PHOTO_INVALIDE');
    expect(await codeErreur(stockage.validerEnvoi(GROUPE, envoi.cle))).toBe('404 NON_TROUVE');
  });

  it('refuse un PNG envoyé sous une clé JPEG', async () => {
    const envoi = await stockage.preparerEnvoi(GROUPE, { type: 'image/jpeg', taille: PNG.length });
    await envoyer(envoi.url, PNG, 'image/jpeg');
    expect(await codeErreur(stockage.validerEnvoi(GROUPE, envoi.cle))).toBe('400 PHOTO_INVALIDE');
  });

  it("refuse et efface un fichier de plus de 10 Mo déposé sous une clé d'envoi", async () => {
    const cle = `envois/${GROUPE}/${randomUUID()}.jpg`;
    const gros = new Uint8Array(PHOTO_TAILLE_MAX + 1);
    gros.set(JPEG);
    await interne.send(new PutObjectCommand({ Bucket: garage?.bucket, Key: cle, Body: gros }));
    expect(await codeErreur(stockage.validerEnvoi(GROUPE, cle))).toBe('400 PHOTO_INVALIDE');
    expect(await codeErreur(stockage.validerEnvoi(GROUPE, cle))).toBe('404 NON_TROUVE');
  });

  it('refuse et efface un fichier vide', async () => {
    const cle = `envois/${GROUPE}/${randomUUID()}.png`;
    await interne.send(new PutObjectCommand({ Bucket: garage?.bucket, Key: cle, Body: '' }));
    expect(await codeErreur(stockage.validerEnvoi(GROUPE, cle))).toBe('400 PHOTO_INVALIDE');
    expect(await codeErreur(stockage.validerEnvoi(GROUPE, cle))).toBe('404 NON_TROUVE');
  });
});
