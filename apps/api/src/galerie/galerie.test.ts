// Tests de la galerie photo d'un groupe (T07.1) sur la base de test (voir test/base-de-test.ts).
// Le stockage Garage est simulé ; ses contrôles réels sont testés dans photos/stockage.test.ts.
import { randomUUID } from 'node:crypto';

import {
  type EnvoisGalerie,
  type Galerie,
  type PhotoGalerie,
  PHOTOS_GROUPE_MAX,
} from '@allonzy/shared';
import type { Express } from 'express';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { creerApplication } from '../application';
import { JetonsAcces } from '../auth/jetons';
import { type PrismaClient, RoleMembre } from '../base';
import { type CorpsErreur, ErreurApi } from '../erreurs';
import { creerJournal } from '../journal';
import { preparerBaseDeTest, urlDeTest } from '../test/base-de-test';
import { routesGalerie } from './routes';
import { ServiceGalerie, type StockageGalerie } from './service';

const url = urlDeTest();
const SECRET = 'secret-de-test-'.padEnd(48, 'x');
const code = (res: { body: unknown }) => (res.body as CorpsErreur).erreur.code;
const EXPIRE = '2030-01-01T00:00:00.000Z';

/** Stockage simulé : une clé d'envoi contenant « refus » joue un fichier refusé par Garage. */
const stockage: StockageGalerie = {
  preparerEnvoi: vi.fn((groupeId: string, demande: { type: string }) => {
    const ext = demande.type === 'image/png' ? 'png' : 'jpg';
    const cle = `envois/${groupeId}/${randomUUID()}.${ext}`;
    return Promise.resolve({ cle, url: `https://s3.test/put/${cle}`, expireLe: EXPIRE });
  }),
  validerEnvoi: vi.fn((groupeId: string, cle: string) => {
    if (cle.includes('refus') || !cle.startsWith(`envois/${groupeId}/`)) {
      return Promise.reject(
        new ErreurApi(
          400,
          'PHOTO_INVALIDE',
          'La photo doit être un JPEG ou un PNG de 10 Mo au plus.',
        ),
      );
    }
    const nouvelle = cle.replace(/^envois\//, 'groupes/');
    return Promise.resolve({ cle: nouvelle, type: 'image/jpeg' as const, taille: 1234 });
  }),
  supprimer: vi.fn(() => Promise.resolve()),
  urlLecture: vi.fn((_groupeId: string, cle: string) =>
    Promise.resolve({ url: `https://s3.test/get/${cle}`, expireLe: EXPIRE }),
  ),
};

describe.skipIf(!url)('galerie photo d’un groupe (allonzy_test)', () => {
  let prisma: PrismaClient;
  let app: Express;
  let sansStockage: Express;
  const surGalerieModifiee = vi.fn();
  const jetonsAcces = new JetonsAcces(SECRET);
  const prefixe = `galerie-${randomUUID().slice(0, 8)}`;
  const groupeIds: string[] = [];
  let compteur = 0;

  beforeAll(() => {
    prisma = preparerBaseDeTest(url);
    const journal = creerJournal({ LOG_LEVEL: 'silent' });
    app = creerApplication(journal, (api) => {
      const service = new ServiceGalerie(prisma, stockage, { surGalerieModifiee });
      api.use(routesGalerie(service, prisma, jetonsAcces));
    });
    sansStockage = creerApplication(journal, (api) => {
      api.use(routesGalerie(new ServiceGalerie(prisma, undefined), prisma, jetonsAcces));
    });
  }, 60_000);

  afterAll(async () => {
    await prisma.groupe.deleteMany({ where: { id: { in: groupeIds } } });
    await prisma.utilisateur.deleteMany({ where: { pseudoCle: { startsWith: prefixe } } });
    await prisma.$disconnect();
  });

  interface Compte {
    id: string;
    pseudo: string;
    jeton: string;
  }

  async function utilisateur(): Promise<Compte> {
    compteur += 1;
    const pseudo = `${prefixe}-U${String(compteur)}`;
    const u = await prisma.utilisateur.create({
      data: { pseudo, pseudoCle: pseudo.toLowerCase(), profilCreeLe: new Date() },
      select: { id: true },
    });
    return { id: u.id, pseudo, jeton: await jetonsAcces.signer(u.id) };
  }

  /** Groupe dont le premier compte est administrateur ; `partis` ont quitté le groupe. */
  async function groupe(membres: Compte[], partis: Compte[] = []) {
    const g = await prisma.groupe.create({
      data: {
        nom: 'Voyage test',
        paysCode: 'JP',
        devise: 'EUR',
        dateDebut: new Date('2027-04-01'),
        dateFin: new Date('2027-04-10'),
        membres: {
          create: [
            ...membres.map((m, i) => ({
              utilisateurId: m.id,
              role: i === 0 ? RoleMembre.ADMIN : RoleMembre.MEMBRE,
            })),
            ...partis.map((m) => ({
              utilisateurId: m.id,
              rejointLe: new Date('2026-01-01'),
              partiLe: new Date('2026-02-01'),
            })),
          ],
        },
      },
      select: { id: true },
    });
    groupeIds.push(g.id);
    return g.id;
  }

  const lire = (jeton: string, g: string, appli = app) =>
    request(appli).get(`/api/v1/groupes/${g}/photos`).set('Authorization', `Bearer ${jeton}`);
  const demander = (jeton: string, g: string, corps: unknown, appli = app) =>
    request(appli)
      .post(`/api/v1/groupes/${g}/photos/envois`)
      .set('Authorization', `Bearer ${jeton}`)
      .send(corps as object);
  const valider = (jeton: string, g: string, corps: unknown) =>
    request(app)
      .post(`/api/v1/groupes/${g}/photos`)
      .set('Authorization', `Bearer ${jeton}`)
      .send(corps as object);

  it('ajoute plusieurs photos, visibles par tous les membres, de la plus récente à la plus ancienne', async () => {
    const [admin, membre] = [await utilisateur(), await utilisateur()];
    const g = await groupe([admin, membre]);

    const vide = await lire(membre.jeton, g);
    expect(vide.status).toBe(200);
    expect(vide.body).toEqual({ photos: [] });

    const demande = await demander(membre.jeton, g, {
      photos: [
        { type: 'image/jpeg', taille: 300_000 },
        { type: 'image/png', taille: 10 * 1024 * 1024 },
      ],
    });
    expect(demande.status).toBe(201);
    const { envois } = demande.body as EnvoisGalerie;
    expect(envois).toHaveLength(2);
    expect(envois[1]?.cle).toMatch(/\.png$/);

    surGalerieModifiee.mockClear();
    const ajoutees: PhotoGalerie[] = [];
    for (const envoi of envois) {
      const res = await valider(membre.jeton, g, { cle: envoi.cle });
      expect(res.status).toBe(201);
      ajoutees.push(res.body as PhotoGalerie);
    }
    expect(surGalerieModifiee).toHaveBeenCalledTimes(2);
    expect(surGalerieModifiee).toHaveBeenCalledWith(g);
    expect(ajoutees[0]).toEqual({
      id: expect.any(String) as string,
      creeLe: expect.any(String) as string,
      auteur: { utilisateurId: membre.id, pseudo: membre.pseudo },
      url: expect.stringContaining(`groupes/${g}/`) as string,
      expireLe: EXPIRE,
    });

    // L'autre membre voit les deux photos, la dernière ajoutée en premier.
    const vue = await lire(admin.jeton, g);
    expect(vue.status).toBe(200);
    expect((vue.body as Galerie).photos.map((p) => p.id)).toEqual(
      [...ajoutees].reverse().map((p) => p.id),
    );
    // T07.2 : chaque photo dit qui l'a ajoutée et quand, sans autre donnée de l'auteur.
    const enBaseParId = new Map(
      (await prisma.photo.findMany({ where: { groupeId: g } })).map((p) => [p.id, p.creeLe]),
    );
    for (const p of (vue.body as Galerie).photos) {
      expect(Object.keys(p.auteur).sort()).toEqual(['pseudo', 'utilisateurId']);
      expect(p.auteur).toEqual({ utilisateurId: membre.id, pseudo: membre.pseudo });
      expect(p.creeLe).toBe(enBaseParId.get(p.id)?.toISOString());
    }
    const enBase = await prisma.photo.findMany({ where: { groupeId: g } });
    expect(enBase.every((p) => p.auteurId === membre.id && p.cle.startsWith(`groupes/${g}/`))).toBe(
      true,
    );
  });

  it('refuse plus de 10 photos par envoi, un type non accepté, une taille trop grande et les champs inconnus', async () => {
    const admin = await utilisateur();
    const g = await groupe([admin]);
    const photo = { type: 'image/jpeg', taille: 1000 };
    for (const corps of [
      { photos: Array.from({ length: 11 }, () => photo) },
      { photos: [] },
      { photos: [{ type: 'image/heic', taille: 1000 }] },
      { photos: [{ type: 'image/gif', taille: 1000 }] },
      { photos: [{ type: 'image/jpeg', taille: 10 * 1024 * 1024 + 1 }] },
      { photos: [photo], nom: 'x.jpg' },
    ]) {
      const res = await demander(admin.jeton, g, corps);
      expect(res.status).toBe(400);
      expect(code(res)).toBe('ENTREE_INVALIDE');
    }
    expect((await demander(admin.jeton, g, { photos: Array(10).fill(photo) })).status).toBe(201);
  });

  it('refuse un fichier non autorisé avec un message clair, sans créer de photo', async () => {
    const admin = await utilisateur();
    const g = await groupe([admin]);
    const res = await valider(admin.jeton, g, { cle: `envois/${g}/refus.jpg` });
    expect(res.status).toBe(400);
    expect(code(res)).toBe('PHOTO_INVALIDE');
    expect((res.body as CorpsErreur).erreur.message).toMatch(/JPEG ou un PNG de 10 Mo au plus/);
    expect(await prisma.photo.count({ where: { groupeId: g } })).toBe(0);

    expect((await valider(admin.jeton, g, {})).status).toBe(400);
    expect((await valider(admin.jeton, g, { cle: 'x', groupeId: g })).status).toBe(400);
  });

  it('refuse une clé déjà ajoutée (409) sans effacer le fichier de la première photo', async () => {
    const admin = await utilisateur();
    const g = await groupe([admin]);
    const cle = `envois/${g}/${randomUUID()}.jpg`;
    expect((await valider(admin.jeton, g, { cle })).status).toBe(201);
    vi.mocked(stockage.supprimer).mockClear();
    const doublon = await valider(admin.jeton, g, { cle });
    expect(doublon.status).toBe(409);
    expect(code(doublon)).toBe('PHOTO_DEJA_AJOUTEE');
    expect(stockage.supprimer).not.toHaveBeenCalled();
    expect(await prisma.photo.count({ where: { groupeId: g } })).toBe(1);
  });

  it('refuse les envois au-delà de 1000 photos par groupe et efface le fichier refusé', async () => {
    const admin = await utilisateur();
    const g = await groupe([admin]);
    await prisma.photo.createMany({
      data: Array.from({ length: PHOTOS_GROUPE_MAX - 1 }, () => ({
        groupeId: g,
        auteurId: admin.id,
        cle: `groupes/${g}/${randomUUID()}.jpg`,
        type: 'image/jpeg',
        taille: 10,
      })),
    });
    const deux = await demander(admin.jeton, g, {
      photos: [
        { type: 'image/jpeg', taille: 10 },
        { type: 'image/jpeg', taille: 10 },
      ],
    });
    expect(deux.status).toBe(409);
    expect(code(deux)).toBe('GALERIE_PLEINE');
    const une = await demander(admin.jeton, g, { photos: [{ type: 'image/jpeg', taille: 10 }] });
    expect(une.status).toBe(201);
    const { envois } = une.body as EnvoisGalerie;
    // Une seconde clé validée alors que la galerie s'est remplie entre-temps : refusée, effacée.
    expect((await valider(admin.jeton, g, { cle: envois[0]?.cle })).status).toBe(201);
    vi.mocked(stockage.supprimer).mockClear();
    const tard = await valider(admin.jeton, g, { cle: `envois/${g}/${randomUUID()}.jpg` });
    expect(code(tard)).toBe('GALERIE_PLEINE');
    expect(stockage.supprimer).toHaveBeenCalledTimes(1);
    expect(await prisma.photo.count({ where: { groupeId: g } })).toBe(PHOTOS_GROUPE_MAX);
  });

  it('réserve la galerie aux membres actifs du groupe', async () => {
    const [admin, intrus, parti] = [await utilisateur(), await utilisateur(), await utilisateur()];
    const g = await groupe([admin], [parti]);
    const { envois } = (
      await demander(admin.jeton, g, { photos: [{ type: 'image/jpeg', taille: 10 }] })
    ).body as EnvoisGalerie;

    for (const compte of [intrus, parti]) {
      expect(code(await lire(compte.jeton, g))).toBe('ACCES_REFUSE');
      expect(
        code(await demander(compte.jeton, g, { photos: [{ type: 'image/jpeg', taille: 10 }] })),
      ).toBe('ACCES_REFUSE');
      expect(code(await valider(compte.jeton, g, { cle: envois[0]?.cle }))).toBe('ACCES_REFUSE');
    }
    expect((await request(app).get(`/api/v1/groupes/${g}/photos`)).status).toBe(401);
    expect(await prisma.photo.count({ where: { groupeId: g } })).toBe(0);
  });

  it('répond 503 quand le stockage des photos n’est pas configuré', async () => {
    const admin = await utilisateur();
    const g = await groupe([admin]);
    const res = await lire(admin.jeton, g, sansStockage);
    expect(res.status).toBe(503);
    expect(code(res)).toBe('STOCKAGE_INDISPONIBLE');
    const envoi = await demander(
      admin.jeton,
      g,
      { photos: [{ type: 'image/jpeg', taille: 10 }] },
      sansStockage,
    );
    expect(envoi.status).toBe(503);
  });
});
