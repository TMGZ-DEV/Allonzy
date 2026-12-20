// Tests de la liste personnelle (T06.4) sur la base de test (voir test/base-de-test.ts).
import { randomUUID } from 'node:crypto';

import { ELEMENTS_LISTE_MAX, type ElementPersonnel, type ListePersonnelle } from '@allonzy/shared';
import type { Express } from 'express';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { creerApplication } from '../application';
import { JetonsAcces } from '../auth/jetons';
import type { PrismaClient } from '../base';
import type { CorpsErreur } from '../erreurs';
import { creerJournal } from '../journal';
import { preparerBaseDeTest, urlDeTest } from '../test/base-de-test';
import { routesListePersonnelle, ServiceListePersonnelle } from './personnelle';

const url = urlDeTest();
const SECRET = 'secret-de-test-'.padEnd(48, 'x');
const code = (res: { body: unknown }) => (res.body as CorpsErreur).erreur.code;

describe.skipIf(!url)('liste personnelle (allonzy_test)', () => {
  let prisma: PrismaClient;
  let app: Express;
  const jetonsAcces = new JetonsAcces(SECRET);
  const prefixe = `perso-${randomUUID().slice(0, 8)}`;
  let compteur = 0;

  beforeAll(() => {
    prisma = preparerBaseDeTest(url);
    app = creerApplication(creerJournal({ LOG_LEVEL: 'silent' }), (api) => {
      api.use(routesListePersonnelle(new ServiceListePersonnelle(prisma), jetonsAcces));
    });
  }, 60_000);

  afterAll(async () => {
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

  const lire = (jeton: string) =>
    request(app).get('/api/v1/liste-personnelle').set('Authorization', `Bearer ${jeton}`);
  const ajouter = (jeton: string, corps: unknown) =>
    request(app)
      .post('/api/v1/liste-personnelle/elements')
      .set('Authorization', `Bearer ${jeton}`)
      .send(corps as object);
  const cocher = (jeton: string, id: string, corps: unknown) =>
    request(app)
      .patch(`/api/v1/liste-personnelle/elements/${id}`)
      .set('Authorization', `Bearer ${jeton}`)
      .send(corps as object);
  const retirer = (jeton: string, id: string) =>
    request(app)
      .delete(`/api/v1/liste-personnelle/elements/${id}`)
      .set('Authorization', `Bearer ${jeton}`);

  it('est vide au départ, puis garde les éléments ajoutés, cochés en bas', async () => {
    const moi = await utilisateur();
    expect((await lire(moi.jeton).expect(200)).body).toEqual({ elements: [] });

    const a = (await ajouter(moi.jeton, { libelle: '  Passeport ' }).expect(201))
      .body as ElementPersonnel;
    expect(a).toEqual({ id: a.id, libelle: 'Passeport', creeLe: a.creeLe, fait: false });
    const b = (await ajouter(moi.jeton, { libelle: 'Chargeur' }).expect(201))
      .body as ElementPersonnel;

    const coche = (await cocher(moi.jeton, a.id, { fait: true }).expect(200))
      .body as ElementPersonnel;
    expect(coche.fait).toBe(true);
    const liste = (await lire(moi.jeton).expect(200)).body as ListePersonnelle;
    expect(liste.elements.map((e) => [e.libelle, e.fait])).toEqual([
      ['Chargeur', false],
      ['Passeport', true],
    ]);

    expect((await cocher(moi.jeton, a.id, { fait: false }).expect(200)).body).toMatchObject({
      fait: false,
    });
    await retirer(moi.jeton, b.id).expect(204);
    expect(((await lire(moi.jeton)).body as ListePersonnelle).elements.map((e) => e.id)).toEqual([
      a.id,
    ]);
  });

  it('n’est ni visible ni modifiable par un autre utilisateur', async () => {
    const moi = await utilisateur();
    const autre = await utilisateur();
    const e = (await ajouter(moi.jeton, { libelle: 'Médicaments' }).expect(201))
      .body as ElementPersonnel;

    expect((await lire(autre.jeton).expect(200)).body).toEqual({ elements: [] });
    expect(code(await cocher(autre.jeton, e.id, { fait: true }).expect(404))).toBe(
      'ELEMENT_INTROUVABLE',
    );
    expect(code(await retirer(autre.jeton, e.id).expect(404))).toBe('ELEMENT_INTROUVABLE');

    const intact = await prisma.elementPersonnel.findUniqueOrThrow({ where: { id: e.id } });
    expect(intact).toMatchObject({ utilisateurId: moi.id, fait: false });
  });

  it('exige d’être connecté', async () => {
    await request(app).get('/api/v1/liste-personnelle').expect(401);
    await request(app)
      .post('/api/v1/liste-personnelle/elements')
      .send({ libelle: 'x' })
      .expect(401);
    await request(app).delete(`/api/v1/liste-personnelle/elements/${randomUUID()}`).expect(401);
    await request(app)
      .patch(`/api/v1/liste-personnelle/elements/${randomUUID()}`)
      .send({ fait: true })
      .expect(401);
  });

  it('refuse les entrées invalides', async () => {
    const moi = await utilisateur();
    await ajouter(moi.jeton, { libelle: '   ' }).expect(400);
    await ajouter(moi.jeton, { libelle: 'x'.repeat(121) }).expect(400);
    // Corps strict : impossible de viser la liste d'un autre ou de forcer un champ.
    await ajouter(moi.jeton, { libelle: 'Sac', utilisateurId: randomUUID() }).expect(400);
    await cocher(moi.jeton, 'pas-un-uuid', { fait: true }).expect(400);
    await cocher(moi.jeton, randomUUID(), { fait: 'oui' }).expect(400);
    await retirer(moi.jeton, 'pas-un-uuid').expect(400);
    expect(code(await retirer(moi.jeton, randomUUID()).expect(404))).toBe('ELEMENT_INTROUVABLE');
    expect(await prisma.elementPersonnel.count({ where: { utilisateurId: moi.id } })).toBe(0);
  });

  it('refuse un élément de plus quand la liste est pleine', async () => {
    const moi = await utilisateur();
    await prisma.elementPersonnel.createMany({
      data: Array.from({ length: ELEMENTS_LISTE_MAX }, (_, i) => ({
        utilisateurId: moi.id,
        libelle: `Élément ${String(i)}`,
      })),
    });
    expect(code(await ajouter(moi.jeton, { libelle: 'Un de trop' }).expect(409))).toBe(
      'LISTE_PLEINE',
    );
  });
});
