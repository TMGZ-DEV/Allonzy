// Tests de la photo dans la messagerie (T03.5) sur la base de test (voir test/base-de-test.ts).
import { randomUUID } from 'node:crypto';

import type { ListeMessages, Message } from '@allonzy/shared';
import type { Express } from 'express';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { creerApplication } from '../application';
import { JetonsAcces } from '../auth/jetons';
import { type PrismaClient, RoleMembre } from '../base';
import type { CorpsErreur } from '../erreurs';
import { creerJournal } from '../journal';
import { preparerBaseDeTest, urlDeTest } from '../test/base-de-test';
import { routesMessages } from './routes';
import { ServiceMessages, type StockageMessages } from './service';

const url = urlDeTest();
const SECRET = 'secret-de-test-'.padEnd(48, 'x');
const EXPIRE = '2030-01-01T00:05:00.000Z';
const code = (res: { body: unknown }) => (res.body as CorpsErreur).erreur.code;

const stockage: StockageMessages = {
  urlLecture: vi.fn((_groupeId: string, cle: string) =>
    Promise.resolve({ url: `https://s3.test/get/${cle}`, expireLe: EXPIRE }),
  ),
};

describe.skipIf(!url)('photo dans la messagerie (allonzy_test)', () => {
  let prisma: PrismaClient;
  let app: Express;
  let sansStockage: Express;
  const diffuses: Message[] = [];
  const jetonsAcces = new JetonsAcces(SECRET);
  const logger = creerJournal({ LOG_LEVEL: 'silent' });
  const prefixe = `mph-${randomUUID().slice(0, 8)}`;
  const groupeIds: string[] = [];
  let compteur = 0;

  beforeAll(() => {
    prisma = preparerBaseDeTest(url);
    const service = new ServiceMessages(prisma, {
      stockage,
      surMessage: (m) => diffuses.push(m),
    });
    app = creerApplication(logger, (api) => {
      api.use(routesMessages(service, prisma, jetonsAcces, 1000));
    });
    sansStockage = creerApplication(logger, (api) => {
      api.use(routesMessages(new ServiceMessages(prisma), prisma, jetonsAcces, 1000));
    });
  }, 60_000);

  afterAll(async () => {
    await prisma.groupe.deleteMany({ where: { id: { in: groupeIds } } });
    await prisma.utilisateur.deleteMany({ where: { pseudoCle: { startsWith: prefixe } } });
    await prisma.$disconnect();
  });

  async function utilisateur() {
    compteur += 1;
    const pseudo = `${prefixe}-U${String(compteur)}`;
    const u = await prisma.utilisateur.create({
      data: { pseudo, pseudoCle: pseudo.toLowerCase(), profilCreeLe: new Date() },
      select: { id: true },
    });
    return { id: u.id, jeton: await jetonsAcces.signer(u.id) };
  }

  async function groupe(membres: { id: string }[]) {
    const g = await prisma.groupe.create({
      data: {
        nom: 'Voyage test',
        paysCode: 'JP',
        devise: 'EUR',
        dateDebut: new Date('2027-04-01'),
        dateFin: new Date('2027-04-10'),
        membres: {
          create: membres.map((m, i) => ({
            utilisateurId: m.id,
            role: i === 0 ? RoleMembre.ADMIN : RoleMembre.MEMBRE,
          })),
        },
      },
      select: { id: true },
    });
    groupeIds.push(g.id);
    return g.id;
  }

  /** Photo déjà validée dans la galerie du groupe (étapes de T07.1 couvertes par ses tests). */
  async function photo(groupeId: string, auteurId: string) {
    const p = await prisma.photo.create({
      data: {
        groupeId,
        auteurId,
        cle: `groupes/${groupeId}/photos/${randomUUID()}.jpg`,
        type: 'image/jpeg',
        taille: 300_000,
        miniature: true,
      },
      select: { id: true, cle: true },
    });
    return p;
  }

  const envoyer = (app_: Express, jeton: string, groupeId: string, corps: unknown) =>
    request(app_)
      .post(`/api/v1/groupes/${groupeId}/messages`)
      .set('Authorization', `Bearer ${jeton}`)
      .send(corps as object);

  it('envoie une photo sans texte, avec ses URL de lecture, et la diffuse', async () => {
    const [a, b] = [await utilisateur(), await utilisateur()];
    const g = await groupe([a, b]);
    const p = await photo(g, b.id);

    const res = await envoyer(app, b.jeton, g, { photoId: p.id });

    expect(res.status).toBe(201);
    const message = res.body as Message;
    expect(message.contenu).toBe('');
    expect(message.photo).toEqual({
      id: p.id,
      url: `https://s3.test/get/${p.cle}`,
      expireLe: EXPIRE,
      miniature: {
        url: `https://s3.test/get/${p.cle.replace(/\.jpg$/, '.min.jpg')}`,
        expireLe: EXPIRE,
      },
    });
    expect(diffuses.find((m) => m.id === message.id)?.photo?.id).toBe(p.id);

    // La conversation relue rend la photo, avec une légende éventuelle.
    await envoyer(app, b.jeton, g, { photoId: p.id, contenu: 'Le temple' });
    const liste = await request(app)
      .get(`/api/v1/groupes/${g}/messages`)
      .set('Authorization', `Bearer ${a.jeton}`);
    const lus = (liste.body as ListeMessages).messages;
    expect(lus.map((m) => [m.contenu, m.photo?.id])).toEqual([
      ['', p.id],
      ['Le temple', p.id],
    ]);
  });

  it('reprend un nouvel essai avec le même identifiant sans doublon', async () => {
    const a = await utilisateur();
    const g = await groupe([a]);
    const p = await photo(g, a.id);
    const id = randomUUID();

    expect((await envoyer(app, a.jeton, g, { id, photoId: p.id })).status).toBe(201);
    expect((await envoyer(app, a.jeton, g, { id, photoId: p.id })).status).toBe(201);
    expect(await prisma.message.count({ where: { groupeId: g } })).toBe(1);
    // Même identifiant, sans la photo : ce n'est pas le même message.
    const autre = await envoyer(app, a.jeton, g, { id, contenu: 'Salut' });
    expect(code(autre)).toBe('IDENTIFIANT_PRIS');
  });

  it('refuse la photo d’un autre membre, d’un autre groupe ou inconnue', async () => {
    const [a, b] = [await utilisateur(), await utilisateur()];
    const g = await groupe([a, b]);
    const ailleurs = await groupe([a]);
    const deB = await photo(g, b.id);
    const horsGroupe = await photo(ailleurs, a.id);

    for (const photoId of [deB.id, horsGroupe.id, randomUUID()]) {
      const res = await envoyer(app, a.jeton, g, { photoId });
      expect(res.status).toBe(404);
      expect(code(res)).toBe('PHOTO_INTROUVABLE');
    }
    expect(await prisma.message.count({ where: { groupeId: g } })).toBe(0);
  });

  it('refuse un message vide sans photo et une photo sur un sondage', async () => {
    const a = await utilisateur();
    const g = await groupe([a]);
    const p = await photo(g, a.id);

    expect((await envoyer(app, a.jeton, g, { contenu: '  ' })).status).toBe(400);
    const sondage = await envoyer(app, a.jeton, g, {
      photoId: p.id,
      contenu: 'Resto ?',
      options: ['A', 'B'],
    });
    expect(sondage.status).toBe(400);
  });

  it('refuse l’envoi à un non-membre', async () => {
    const [a, intrus] = [await utilisateur(), await utilisateur()];
    const g = await groupe([a]);
    const p = await photo(g, a.id);

    expect((await envoyer(app, intrus.jeton, g, { photoId: p.id })).status).toBe(403);
  });

  it('répond 503 quand le stockage des photos n’est pas configuré', async () => {
    const a = await utilisateur();
    const g = await groupe([a]);
    const p = await photo(g, a.id);

    const res = await envoyer(sansStockage, a.jeton, g, { photoId: p.id });
    expect(res.status).toBe(503);
  });

  it('garde le message quand sa photo est effacée', async () => {
    const a = await utilisateur();
    const g = await groupe([a]);
    const p = await photo(g, a.id);
    const envoi = await envoyer(app, a.jeton, g, { photoId: p.id });

    await prisma.photo.delete({ where: { id: p.id } });

    const lu = await prisma.message.findUniqueOrThrow({
      where: { id: (envoi.body as Message).id },
    });
    expect(lu.photoId).toBeNull();
  });
});
