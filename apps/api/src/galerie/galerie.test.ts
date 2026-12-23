// Tests de la galerie photo d'un groupe (T07.1, miniatures T07.10) sur la base de test (voir test/base-de-test.ts).
// Le stockage Garage est simulé ; ses contrôles réels sont testés dans photos/stockage.test.ts.
import { randomBytes, randomUUID } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import { PassThrough, Readable } from 'node:stream';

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
import { lireZip, morceler } from '../test/lire-zip';
import { routesGalerie } from './routes';
import { ServiceGalerie, type StockageGalerie } from './service';

const url = urlDeTest();
const SECRET = 'secret-de-test-'.padEnd(48, 'x');
const code = (res: { body: unknown }) => (res.body as CorpsErreur).erreur.code;
const EXPIRE = '2030-01-01T00:00:00.000Z';

/** Contenu des photos déposées par les tests de téléchargement, par clé. */
const fichiers = new Map<string, Buffer>();
/** Flux retenus par les tests (téléchargement en cours), par clé : prioritaires sur `fichiers`. */
const flux = new Map<string, PassThrough>();

/**
 * Stockage simulé : une clé d'envoi contenant « refus » joue un fichier refusé par Garage ; une clé
 * absente de `fichiers` se lit comme un fichier de 5 octets (taille différente de celle en base).
 */
const stockage: StockageGalerie = {
  lire: vi.fn((_groupeId: string, cle: string) => {
    const retenu = flux.get(cle);
    if (retenu) return Promise.resolve(retenu);
    const contenu = fichiers.get(cle) ?? Buffer.from('court');
    return Promise.resolve(Readable.from(morceler(contenu, 64)));
  }),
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
  validerMiniature: vi.fn((groupeId: string, cle: string) =>
    cle.includes('refus') || !cle.startsWith(`envois/${groupeId}/`)
      ? Promise.reject(
          new ErreurApi(400, 'PHOTO_INVALIDE', 'La miniature doit être un JPEG de 1 Mo au plus.'),
        )
      : Promise.resolve(),
  ),
  abandonnerEnvoi: vi.fn(() => Promise.resolve()),
  supprimer: vi.fn(() => Promise.resolve()),
  urlLecture: vi.fn((_groupeId: string, cle: string) =>
    Promise.resolve({ url: `https://s3.test/get/${cle}`, expireLe: EXPIRE }),
  ),
};

describe.skipIf(!url)('galerie photo d’un groupe (allonzy_test)', () => {
  let prisma: PrismaClient;
  let app: Express;
  let sansStockage: Express;
  let unSeulTelechargement: Express;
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
    // Un téléchargement par IP et par quart d'heure : la limite est atteinte au second.
    unSeulTelechargement = creerApplication(journal, (api) => {
      const service = new ServiceGalerie(prisma, stockage);
      api.use(routesGalerie(service, prisma, jetonsAcces, undefined, 1));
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

  async function utilisateur(nom?: string): Promise<Compte> {
    compteur += 1;
    const pseudo = `${prefixe}-${nom ?? `U${String(compteur)}`}`;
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
    expect(vide.body).toEqual({ photos: [], aimees: [] });

    const demande = await demander(membre.jeton, g, {
      photos: [
        { type: 'image/jpeg', taille: 300_000, tailleMiniature: 30_000 },
        { type: 'image/png', taille: 10 * 1024 * 1024, tailleMiniature: 1024 * 1024 },
      ],
    });
    expect(demande.status).toBe(201);
    const { envois } = demande.body as EnvoisGalerie;
    expect(envois).toHaveLength(2);
    expect(envois[1]?.cle).toMatch(/\.png$/);

    surGalerieModifiee.mockClear();
    const ajoutees: PhotoGalerie[] = [];
    for (const envoi of envois) {
      expect(envoi.miniature.cle).toMatch(new RegExp(`^envois/${g}/.+\\.jpg$`));
      const res = await valider(membre.jeton, g, {
        cle: envoi.cle,
        cleMiniature: envoi.miniature.cle,
      });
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
      miniature: {
        url: expect.stringMatching(new RegExp(`groupes/${g}/[^/]+\\.min\\.jpg$`)) as string,
        expireLe: EXPIRE,
      },
    });
    // T07.10 : la miniature est validée à côté de la photo, celle de l'envoi correspondant.
    expect(stockage.validerMiniature).toHaveBeenCalledWith(
      g,
      envois[0]?.miniature.cle,
      expect.stringMatching(/^groupes\//),
    );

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

  it('trie la galerie par date d’ajout ou par auteur, dans les deux ordres (T07.7)', async () => {
    // « Bob » en majuscule : le tri ignore la casse (alice avant Bob).
    const [alice, bob] = [await utilisateur('alice'), await utilisateur('Bob')];
    const g = await groupe([alice, bob]);
    const photo = async (auteur: Compte, creeLe: string) =>
      (
        await prisma.photo.create({
          data: {
            groupeId: g,
            auteurId: auteur.id,
            cle: `groupes/${g}/${randomUUID()}.jpg`,
            type: 'image/jpeg',
            taille: 1234,
            creeLe: new Date(creeLe),
          },
          select: { id: true },
        })
      ).id;
    const p1 = await photo(alice, '2027-04-01T10:00:00Z');
    const p2 = await photo(bob, '2027-04-02T10:00:00Z');
    const p3 = await photo(alice, '2027-04-03T10:00:00Z');
    const ordre = async (requete: string) => {
      const res = await request(app)
        .get(`/api/v1/groupes/${g}/photos${requete}`)
        .set('Authorization', `Bearer ${bob.jeton}`);
      expect(res.status).toBe(200);
      return (res.body as Galerie).photos.map((p) => p.id);
    };

    expect(await ordre('')).toEqual([p3, p2, p1]);
    expect(await ordre('?tri=date&ordre=desc')).toEqual([p3, p2, p1]);
    expect(await ordre('?tri=date&ordre=asc')).toEqual([p1, p2, p3]);
    expect(await ordre('?ordre=asc')).toEqual([p1, p2, p3]);
    // Par auteur : ses photos restent groupées, les plus récentes d'abord.
    expect(await ordre('?tri=auteur')).toEqual([p2, p3, p1]);
    expect(await ordre('?tri=auteur&ordre=asc')).toEqual([p3, p1, p2]);

    for (const requete of ['?tri=taille', '?ordre=haut', '?tri=date&tri=auteur', '?page=2']) {
      const res = await request(app)
        .get(`/api/v1/groupes/${g}/photos${requete}`)
        .set('Authorization', `Bearer ${bob.jeton}`);
      expect(res.status).toBe(400);
      expect(code(res)).toBe('ENTREE_INVALIDE');
    }
    const intrus = await utilisateur();
    const refus = await request(app)
      .get(`/api/v1/groupes/${g}/photos?tri=auteur&ordre=asc`)
      .set('Authorization', `Bearer ${intrus.jeton}`);
    expect(code(refus)).toBe('ACCES_REFUSE');
  });

  describe('photos aimées (T07.8)', () => {
    const aimer = (jeton: string, g: string, photoId: string) =>
      request(app)
        .put(`/api/v1/groupes/${g}/photos/${photoId}/aime`)
        .set('Authorization', `Bearer ${jeton}`);
    const nePlusAimer = (jeton: string, g: string, photoId: string) =>
      request(app)
        .delete(`/api/v1/groupes/${g}/photos/${photoId}/aime`)
        .set('Authorization', `Bearer ${jeton}`);
    const aimees = async (jeton: string, g: string) => {
      const res = await lire(jeton, g);
      expect(res.status).toBe(200);
      return (res.body as Galerie).aimees.map((p) => p.id);
    };
    const photo = async (g: string, auteur: Compte) =>
      (
        await prisma.photo.create({
          data: {
            groupeId: g,
            auteurId: auteur.id,
            cle: `groupes/${g}/${randomUUID()}.jpg`,
            type: 'image/jpeg',
            taille: 1234,
          },
          select: { id: true },
        })
      ).id;

    it('range mes photos aimées, la dernière en premier, sans les montrer aux autres', async () => {
      const [admin, membre] = [await utilisateur(), await utilisateur()];
      const g = await groupe([admin, membre]);
      const [p1, p2, p3] = [await photo(g, admin), await photo(g, admin), await photo(g, admin)];
      const avant = ((await lire(membre.jeton, g)).body as Galerie).photos;
      surGalerieModifiee.mockClear();

      expect((await aimer(membre.jeton, g, p3)).status).toBe(204);
      expect((await aimer(membre.jeton, g, p1)).status).toBe(204);
      expect(await aimees(membre.jeton, g)).toEqual([p1, p3]);
      // Aimer deux fois ne compte qu'une fois et ne change pas l'ordre.
      expect((await aimer(membre.jeton, g, p3)).status).toBe(204);
      expect(await aimees(membre.jeton, g)).toEqual([p1, p3]);
      expect(await prisma.like.count({ where: { photoId: p3 } })).toBe(1);

      // Personnel : rien chez l'autre membre, aucun événement, galerie inchangée.
      expect(await aimees(admin.jeton, g)).toEqual([]);
      expect(surGalerieModifiee).not.toHaveBeenCalled();
      const { photos, aimees: miennes } = (await lire(membre.jeton, g)).body as Galerie;
      expect(photos).toEqual(avant);
      expect(miennes[0]).toEqual(photos.find((p) => p.id === p1));

      expect((await aimer(admin.jeton, g, p2)).status).toBe(204);
      expect((await nePlusAimer(membre.jeton, g, p1)).status).toBe(204);
      expect((await nePlusAimer(membre.jeton, g, p1)).status).toBe(204);
      // Retirer le sien ne touche pas celui d'un autre.
      expect((await nePlusAimer(membre.jeton, g, p2)).status).toBe(204);
      expect(await aimees(membre.jeton, g)).toEqual([p3]);
      expect(await aimees(admin.jeton, g)).toEqual([p2]);

      // Photo supprimée : elle quitte les favoris.
      await prisma.photo.delete({ where: { id: p3 } });
      expect(await aimees(membre.jeton, g)).toEqual([]);
      expect(await prisma.like.count({ where: { photoId: p3 } })).toBe(0);
    });

    it('refuse un non-membre, une photo d’un autre groupe et un identifiant invalide', async () => {
      const [admin, parti, intrus] = [
        await utilisateur(),
        await utilisateur(),
        await utilisateur(),
      ];
      const g = await groupe([admin], [parti]);
      const autre = await groupe([admin]);
      const [ici, ailleurs] = [await photo(g, admin), await photo(autre, admin)];

      for (const compte of [parti, intrus]) {
        for (const action of [aimer, nePlusAimer]) {
          const res = await action(compte.jeton, g, ici);
          expect(res.status).toBe(403);
          expect(code(res)).toBe('ACCES_REFUSE');
        }
      }
      expect((await request(app).put(`/api/v1/groupes/${g}/photos/${ici}/aime`)).status).toBe(401);
      expect((await aimer(admin.jeton, g, ailleurs)).status).toBe(404);
      expect((await aimer(admin.jeton, g, randomUUID())).status).toBe(404);
      expect((await aimer(admin.jeton, g, 'pas-un-uuid')).status).toBe(400);
      expect((await nePlusAimer(admin.jeton, g, 'pas-un-uuid')).status).toBe(400);
      expect(await prisma.like.count({ where: { photoId: { in: [ici, ailleurs] } } })).toBe(0);

      // Aimée dans son groupe : invisible et intouchable depuis l'autre.
      expect((await aimer(admin.jeton, autre, ailleurs)).status).toBe(204);
      expect(await aimees(admin.jeton, g)).toEqual([]);
      expect((await nePlusAimer(admin.jeton, g, ailleurs)).status).toBe(204);
      expect(await aimees(admin.jeton, autre)).toEqual([ailleurs]);
    });
  });

  it('refuse plus de 10 photos par envoi, un type non accepté, une taille trop grande et les champs inconnus', async () => {
    const admin = await utilisateur();
    const g = await groupe([admin]);
    const photo = { type: 'image/jpeg', taille: 1000, tailleMiniature: 100 };
    for (const corps of [
      { photos: Array.from({ length: 11 }, () => photo) },
      { photos: [] },
      { photos: [{ ...photo, type: 'image/heic' }] },
      { photos: [{ ...photo, type: 'image/gif' }] },
      { photos: [{ ...photo, taille: 10 * 1024 * 1024 + 1 }] },
      // T07.10 : miniature obligatoire, de 1 Mo au plus.
      { photos: [{ type: 'image/jpeg', taille: 1000 }] },
      { photos: [{ ...photo, tailleMiniature: 1024 * 1024 + 1 }] },
      { photos: [{ ...photo, tailleMiniature: 0 }] },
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
    const res = await valider(admin.jeton, g, {
      cle: `envois/${g}/refus.jpg`,
      cleMiniature: `envois/${g}/${randomUUID()}.jpg`,
    });
    expect(res.status).toBe(400);
    expect(code(res)).toBe('PHOTO_INVALIDE');
    expect((res.body as CorpsErreur).erreur.message).toMatch(/JPEG ou un PNG de 10 Mo au plus/);
    expect(await prisma.photo.count({ where: { groupeId: g } })).toBe(0);

    expect((await valider(admin.jeton, g, {})).status).toBe(400);
    expect((await valider(admin.jeton, g, { cle: 'x', groupeId: g })).status).toBe(400);
    // T07.10 : une photo sans miniature, ou avec sa propre clé comme miniature, est refusée.
    const meme = `envois/${g}/${randomUUID()}.jpg`;
    expect((await valider(admin.jeton, g, { cle: meme, cleMiniature: meme })).status).toBe(400);
    expect((await valider(admin.jeton, g, { cle: `envois/${g}/${randomUUID()}.jpg` })).status).toBe(
      400,
    );
  });

  it('refuse une photo dont la miniature est refusée et efface la photo déjà copiée (T07.10)', async () => {
    const admin = await utilisateur();
    const g = await groupe([admin]);
    vi.mocked(stockage.supprimer).mockClear();
    const res = await valider(admin.jeton, g, {
      cle: `envois/${g}/${randomUUID()}.jpg`,
      cleMiniature: `envois/${g}/refus.jpg`,
    });
    expect(res.status).toBe(400);
    expect((res.body as CorpsErreur).erreur.message).toMatch(/miniature/);
    expect(stockage.supprimer).toHaveBeenCalledWith(g, expect.stringMatching(/^groupes\//));
    expect(await prisma.photo.count({ where: { groupeId: g } })).toBe(0);
  });

  it('efface la miniature déposée quand la photo est refusée (T07.10)', async () => {
    const admin = await utilisateur();
    const g = await groupe([admin]);
    const cleMiniature = `envois/${g}/${randomUUID()}.jpg`;
    vi.mocked(stockage.abandonnerEnvoi).mockClear();
    const res = await valider(admin.jeton, g, { cle: `envois/${g}/refus.jpg`, cleMiniature });
    expect(res.status).toBe(400);
    expect(stockage.abandonnerEnvoi).toHaveBeenCalledWith(g, cleMiniature);
  });

  it('sert la photo elle-même comme miniature pour une photo ajoutée avant T07.10', async () => {
    const admin = await utilisateur();
    const g = await groupe([admin]);
    await prisma.photo.create({
      data: {
        groupeId: g,
        auteurId: admin.id,
        cle: `groupes/${g}/${randomUUID()}.jpg`,
        type: 'image/jpeg',
        taille: 10,
      },
    });
    const [photo] = ((await lire(admin.jeton, g)).body as Galerie).photos;
    expect(photo?.miniature).toEqual({ url: photo?.url, expireLe: photo?.expireLe });
  });

  it('refuse une clé déjà ajoutée (409) sans effacer le fichier de la première photo', async () => {
    const admin = await utilisateur();
    const g = await groupe([admin]);
    const ajout = { cle: `envois/${g}/${randomUUID()}.jpg`, cleMiniature: `envois/${g}/m.jpg` };
    expect((await valider(admin.jeton, g, ajout)).status).toBe(201);
    vi.mocked(stockage.supprimer).mockClear();
    const doublon = await valider(admin.jeton, g, ajout);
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
        { type: 'image/jpeg', taille: 10, tailleMiniature: 10 },
        { type: 'image/jpeg', taille: 10, tailleMiniature: 10 },
      ],
    });
    expect(deux.status).toBe(409);
    expect(code(deux)).toBe('GALERIE_PLEINE');
    const une = await demander(admin.jeton, g, {
      photos: [{ type: 'image/jpeg', taille: 10, tailleMiniature: 10 }],
    });
    expect(une.status).toBe(201);
    const { envois } = une.body as EnvoisGalerie;
    // Une seconde clé validée alors que la galerie s'est remplie entre-temps : refusée, effacée.
    const premier = { cle: envois[0]?.cle, cleMiniature: envois[0]?.miniature.cle };
    expect((await valider(admin.jeton, g, premier)).status).toBe(201);
    vi.mocked(stockage.supprimer).mockClear();
    const tard = await valider(admin.jeton, g, {
      cle: `envois/${g}/${randomUUID()}.jpg`,
      cleMiniature: `envois/${g}/${randomUUID()}.jpg`,
    });
    expect(code(tard)).toBe('GALERIE_PLEINE');
    expect(stockage.supprimer).toHaveBeenCalledTimes(1);
    expect(await prisma.photo.count({ where: { groupeId: g } })).toBe(PHOTOS_GROUPE_MAX);
  });

  it('réserve la galerie aux membres actifs du groupe', async () => {
    const [admin, intrus, parti] = [await utilisateur(), await utilisateur(), await utilisateur()];
    const g = await groupe([admin], [parti]);
    const { envois } = (
      await demander(admin.jeton, g, {
        photos: [{ type: 'image/jpeg', taille: 10, tailleMiniature: 10 }],
      })
    ).body as EnvoisGalerie;

    for (const compte of [intrus, parti]) {
      expect(code(await lire(compte.jeton, g))).toBe('ACCES_REFUSE');
      expect(
        code(
          await demander(compte.jeton, g, {
            photos: [{ type: 'image/jpeg', taille: 10, tailleMiniature: 10 }],
          }),
        ),
      ).toBe('ACCES_REFUSE');
      const ajout = { cle: envois[0]?.cle, cleMiniature: envois[0]?.miniature.cle };
      expect(code(await valider(compte.jeton, g, ajout))).toBe('ACCES_REFUSE');
    }
    expect((await request(app).get(`/api/v1/groupes/${g}/photos`)).status).toBe(401);
    expect(await prisma.photo.count({ where: { groupeId: g } })).toBe(0);
  });

  /** Photos créées directement en base, avec leur contenu simulé dans le stockage. */
  async function photos(g: string, auteur: Compte, tailles: number[], type = 'image/jpeg') {
    const creees = [];
    for (const [i, taille] of tailles.entries()) {
      const cle = `groupes/${g}/${randomUUID()}.${type === 'image/png' ? 'png' : 'jpg'}`;
      fichiers.set(cle, randomBytes(taille));
      creees.push(
        await prisma.photo.create({
          data: {
            groupeId: g,
            auteurId: auteur.id,
            cle,
            type,
            taille,
            creeLe: new Date(Date.UTC(2027, 3, 2 + i, 10)),
          },
          select: { id: true, cle: true },
        }),
      );
    }
    return creees;
  }

  /** Téléchargement lu en entier, en binaire. */
  const telecharger = (jeton: string, g: string, ids: string, appli = app) =>
    request(appli)
      .get(`/api/v1/groupes/${g}/photos/telechargement`)
      .query({ ids })
      .set('Authorization', `Bearer ${jeton}`)
      .buffer(true)
      .parse((res, fin) => {
        const morceaux: Buffer[] = [];
        res.on('data', (m: Buffer) => morceaux.push(m));
        res.on('end', () => {
          fin(null, Buffer.concat(morceaux));
        });
      });

  it('télécharge une photo seule en qualité d’origine, sans archive', async () => {
    const [admin, membre] = [await utilisateur(), await utilisateur()];
    const g = await groupe([admin, membre]);
    const [photo] = await photos(g, admin, [5000], 'image/png');
    const res = await telecharger(membre.jeton, g, photo?.id ?? '');
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toBe('image/png');
    expect(res.headers['content-length']).toBe('5000');
    expect(res.headers['content-disposition']).toBe(
      'attachment; filename="allonzy-2027-04-02-001.png"',
    );
    expect((res.body as Buffer).equals(fichiers.get(photo?.cle ?? '') ?? Buffer.alloc(0))).toBe(
      true,
    );
  });

  it('télécharge plusieurs photos dans une archive ZIP, de la plus récente à la plus ancienne', async () => {
    const admin = await utilisateur();
    const g = await groupe([admin]);
    const [ancienne, recente] = await photos(g, admin, [3000, 70_000]);
    const res = await telecharger(admin.jeton, g, `${ancienne?.id ?? ''},${recente?.id ?? ''}`);
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toBe('application/zip');
    expect(res.headers['content-disposition']).toMatch(
      /^attachment; filename="allonzy-photos-\d{4}-\d{2}-\d{2}\.zip"$/,
    );
    const archive = res.body as Buffer;
    expect(res.headers['content-length']).toBe(String(archive.length));
    const contenu = lireZip(archive);
    expect(contenu.map((f) => f.nom)).toEqual([
      'allonzy-2027-04-03-001.jpg',
      'allonzy-2027-04-02-002.jpg',
    ]);
    expect(contenu[0]?.contenu.equals(fichiers.get(recente?.cle ?? '') ?? Buffer.alloc(0))).toBe(
      true,
    );
    expect(contenu[1]?.contenu.equals(fichiers.get(ancienne?.cle ?? '') ?? Buffer.alloc(0))).toBe(
      true,
    );
  });

  it('refuse une sélection invalide, une photo d’un autre groupe et les non-membres', async () => {
    const [admin, intrus, parti] = [await utilisateur(), await utilisateur(), await utilisateur()];
    const g = await groupe([admin], [parti]);
    const autre = await groupe([intrus]);
    const [photo] = await photos(g, admin, [100]);
    const [etrangere] = await photos(autre, intrus, [100]);
    const id = photo?.id ?? '';

    for (const ids of ['', 'x', `${id},${id}`]) {
      const res = await telecharger(admin.jeton, g, ids);
      expect(res.status).toBe(400);
    }
    const sansIds = await request(app)
      .get(`/api/v1/groupes/${g}/photos/telechargement`)
      .set('Authorization', `Bearer ${admin.jeton}`);
    expect(sansIds.status).toBe(400);
    // Photo d'un autre groupe, même mêlée à une photo du groupe : introuvable, rien n'est envoyé.
    for (const ids of [etrangere?.id ?? '', `${id},${etrangere?.id ?? ''}`, randomUUID()]) {
      const res = await request(app)
        .get(`/api/v1/groupes/${g}/photos/telechargement`)
        .query({ ids })
        .set('Authorization', `Bearer ${admin.jeton}`);
      expect(res.status).toBe(404);
      expect(code(res)).toBe('NON_TROUVE');
    }
    for (const compte of [intrus, parti]) {
      const res = await request(app)
        .get(`/api/v1/groupes/${g}/photos/telechargement`)
        .query({ ids: id })
        .set('Authorization', `Bearer ${compte.jeton}`);
      expect(code(res)).toBe('ACCES_REFUSE');
    }
    const anonyme = await request(app)
      .get(`/api/v1/groupes/${g}/photos/telechargement`)
      .query({ ids: id });
    expect(anonyme.status).toBe(401);
  });

  it('refuse un second téléchargement simultané du même compte (429)', async () => {
    const [admin, membre] = [await utilisateur(), await utilisateur()];
    const g = await groupe([admin, membre]);
    const [lente] = await photos(g, admin, [10]);
    const retenu = new PassThrough();
    flux.set(lente?.cle ?? '', retenu);
    const premier = telecharger(admin.jeton, g, lente?.id ?? '').then((res) => res);
    await vi.waitFor(() => {
      expect(stockage.lire).toHaveBeenCalledWith(g, lente?.cle);
    });

    const second = await request(app)
      .get(`/api/v1/groupes/${g}/photos/telechargement`)
      .query({ ids: lente?.id ?? '' })
      .set('Authorization', `Bearer ${admin.jeton}`);
    expect(second.status).toBe(429);
    expect(code(second)).toBe('TELECHARGEMENT_EN_COURS');
    // Un autre membre n'est pas gêné.
    flux.delete(lente?.cle ?? '');
    expect((await telecharger(membre.jeton, g, lente?.id ?? '')).status).toBe(200);

    retenu.end(fichiers.get(lente?.cle ?? ''));
    expect((await premier).status).toBe(200);
    // Le premier fini, le compte peut de nouveau télécharger.
    expect((await telecharger(admin.jeton, g, lente?.id ?? '')).status).toBe(200);
  });

  it('limite les téléchargements par IP', async () => {
    const admin = await utilisateur();
    const g = await groupe([admin]);
    const [photo] = await photos(g, admin, [10]);
    const id = photo?.id ?? '';
    expect((await telecharger(admin.jeton, g, id, unSeulTelechargement)).status).toBe(200);
    expect((await telecharger(admin.jeton, g, id, unSeulTelechargement)).status).toBe(429);
  });

  it('arrête de lire le stockage quand le client part en plein envoi', async () => {
    const admin = await utilisateur();
    const g = await groupe([admin]);
    const [photo] = await photos(g, admin, [200_000]);
    const retenu = new PassThrough();
    flux.set(photo?.cle ?? '', retenu);
    const serveur = app.listen(0);
    try {
      const { port } = serveur.address() as AddressInfo;
      const controle = new AbortController();
      // Premier morceau prêt d'avance : les en-têtes partent avec lui.
      retenu.write(Buffer.alloc(1000));
      const reponse = await fetch(
        `http://127.0.0.1:${String(port)}/api/v1/groupes/${g}/photos/telechargement?ids=${photo?.id ?? ''}`,
        { headers: { Authorization: `Bearer ${admin.jeton}` }, signal: controle.signal },
      );
      const lecteur = reponse.body?.getReader();
      await lecteur?.read();
      controle.abort();
      // Le morceau suivant trouve la connexion fermée : la lecture du stockage est abandonnée.
      await vi.waitFor(() => {
        retenu.write(Buffer.alloc(1000));
        expect(retenu.destroyed).toBe(true);
      });
    } finally {
      flux.delete(photo?.cle ?? '');
      serveur.close();
    }
    // Le compte n'est pas resté bloqué « en cours ».
    const res = await telecharger(admin.jeton, g, photo?.id ?? '');
    expect(res.status).toBe(200);
  });

  it('coupe la connexion si un fichier n’a pas la taille enregistrée, sans envoyer une archive fausse', async () => {
    const admin = await utilisateur();
    const g = await groupe([admin]);
    const [bonne, abimee] = await photos(g, admin, [100, 100]);
    fichiers.delete(abimee?.cle ?? '');
    await expect(
      telecharger(admin.jeton, g, `${bonne?.id ?? ''},${abimee?.id ?? ''}`),
    ).rejects.toThrow();
  });

  const supprimer = (jeton: string, g: string, corps: unknown, appli = app) =>
    request(appli)
      .post(`/api/v1/groupes/${g}/photos/suppression`)
      .set('Authorization', `Bearer ${jeton}`)
      .send(corps as object);

  it('supprime plusieurs photos de leur auteur, pour tous les membres, fichiers compris (T07.6)', async () => {
    const [admin, auteur] = [await utilisateur(), await utilisateur()];
    const g = await groupe([admin, auteur]);
    const [p1, p2, gardee] = await photos(g, auteur, [100, 100, 100]);
    const message = await prisma.message.create({
      data: { groupeId: g, auteurId: auteur.id, contenu: 'Le temple', photoId: p1?.id ?? '' },
      select: { id: true },
    });
    const sansTexte = await prisma.message.create({
      data: { groupeId: g, auteurId: auteur.id, contenu: '', photoId: p2?.id ?? '' },
      select: { id: true },
    });
    vi.mocked(stockage.supprimer).mockClear();
    surGalerieModifiee.mockClear();

    const res = await supprimer(auteur.jeton, g, { ids: [p1?.id, p2?.id] });
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ supprimees: 2 });
    const restantes = (await lire(admin.jeton, g)).body as Galerie;
    expect(restantes.photos.map((p) => p.id)).toEqual([gardee?.id]);
    expect(
      vi
        .mocked(stockage.supprimer)
        .mock.calls.map(([, cle]) => cle)
        .sort(),
    ).toEqual([p1?.cle, p2?.cle].sort());
    expect(surGalerieModifiee).toHaveBeenCalledWith(g);
    // Le message avec texte reste, sans la photo ; le message photo sans texte, vide, est effacé.
    const lu = await prisma.message.findUnique({ where: { id: message.id } });
    expect(lu?.photoId).toBeNull();
    expect(await prisma.message.count({ where: { id: sansTexte.id } })).toBe(0);
  });

  it('laisse l’administrateur supprimer les photos des autres, pas un simple membre (T07.6)', async () => {
    const [admin, auteur, autre] = [await utilisateur(), await utilisateur(), await utilisateur()];
    const g = await groupe([admin, auteur, autre]);
    const [sienne] = await photos(g, autre, [100]);
    const [photo] = await photos(g, auteur, [100]);

    // Sélection mêlant une photo à soi et celle d'un autre : rien n'est supprimé.
    surGalerieModifiee.mockClear();
    const refus = await supprimer(autre.jeton, g, { ids: [sienne?.id, photo?.id] });
    expect(refus.status).toBe(403);
    expect(code(refus)).toBe('SUPPRESSION_REFUSEE');
    expect(await prisma.photo.count({ where: { groupeId: g } })).toBe(2);
    expect(surGalerieModifiee).not.toHaveBeenCalled();

    const res = await supprimer(admin.jeton, g, { ids: [photo?.id] });
    expect(res.status).toBe(200);
    expect(await prisma.photo.count({ where: { id: photo?.id ?? '' } })).toBe(0);
  });

  it('garde les photos supprimées hors galerie même si un fichier résiste au stockage (T07.6)', async () => {
    const admin = await utilisateur();
    const g = await groupe([admin]);
    const [photo] = await photos(g, admin, [100]);
    vi.mocked(stockage.supprimer).mockRejectedValueOnce(new Error('Garage injoignable'));
    const res = await supprimer(admin.jeton, g, { ids: [photo?.id] });
    expect(res.status).toBe(200);
    expect(await prisma.photo.count({ where: { groupeId: g } })).toBe(0);
  });

  it('refuse une suppression invalide, une photo d’un autre groupe et les non-membres (T07.6)', async () => {
    const [admin, intrus, parti] = [await utilisateur(), await utilisateur(), await utilisateur()];
    const g = await groupe([admin], [parti]);
    const autre = await groupe([intrus]);
    const [photo] = await photos(g, admin, [100]);
    const [etrangere] = await photos(autre, intrus, [100]);
    const id = photo?.id ?? '';

    const invalides = [
      {},
      { ids: [] },
      { ids: ['x'] },
      { ids: [id, id] },
      { ids: [id], auteurId: admin.id },
      { ids: Array.from({ length: 101 }, () => randomUUID()) },
    ];
    for (const corps of invalides) {
      expect((await supprimer(admin.jeton, g, corps)).status).toBe(400);
    }
    for (const ids of [[etrangere?.id], [id, etrangere?.id], [randomUUID()]]) {
      const res = await supprimer(admin.jeton, g, { ids });
      expect(res.status).toBe(404);
      expect(code(res)).toBe('NON_TROUVE');
    }
    for (const compte of [intrus, parti]) {
      expect(code(await supprimer(compte.jeton, g, { ids: [id] }))).toBe('ACCES_REFUSE');
    }
    const anonyme = await request(app)
      .post(`/api/v1/groupes/${g}/photos/suppression`)
      .send({ ids: [id] });
    expect(anonyme.status).toBe(401);
    expect(await prisma.photo.count({ where: { id: { in: [id, etrangere?.id ?? ''] } } })).toBe(2);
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
      { photos: [{ type: 'image/jpeg', taille: 10, tailleMiniature: 10 }] },
      sansStockage,
    );
    expect(envoi.status).toBe(503);
    const archive = await request(sansStockage)
      .get(`/api/v1/groupes/${g}/photos/telechargement`)
      .query({ ids: randomUUID() })
      .set('Authorization', `Bearer ${admin.jeton}`);
    expect(archive.status).toBe(503);
    // Suppression sans stockage : rien n'est effacé en base, aucun fichier ne reste orphelin.
    const [photo] = await photos(g, admin, [100]);
    expect((await supprimer(admin.jeton, g, { ids: [photo?.id] }, sansStockage)).status).toBe(503);
    expect(await prisma.photo.count({ where: { groupeId: g } })).toBe(1);
  });
});
