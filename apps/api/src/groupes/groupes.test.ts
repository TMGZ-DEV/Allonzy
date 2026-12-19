// Tests de la création d'un groupe (T02.1) sur la base de test (voir test/base-de-test.ts).
import { randomUUID } from 'node:crypto';

import type { Express } from 'express';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import type { Groupe } from '@allonzy/shared';

import { creerApplication } from '../application';
import { JetonsAcces } from '../auth/jetons';
import { type PrismaClient, RoleMembre } from '../base';
import type { CorpsErreur } from '../erreurs';
import { creerJournal } from '../journal';
import { preparerBaseDeTest, urlDeTest } from '../test/base-de-test';
import { routesGroupes } from './routes';
import { ServiceGroupes } from './service';

const url = urlDeTest();
const SECRET = 'secret-de-test-'.padEnd(48, 'x');

const erreur = (res: { body: unknown }) => (res.body as CorpsErreur).erreur;

const VALIDE = {
  nom: 'Tokyo entre amis',
  paysCode: 'JP',
  ville: 'Tokyo',
  dateDebut: '2027-04-01',
  dateFin: '2027-04-10',
  devise: 'EUR',
};

describe.skipIf(!url)('création d’un groupe (allonzy_test)', () => {
  let prisma: PrismaClient;
  let app: Express;
  const jetonsAcces = new JetonsAcces(SECRET);
  const prefixe = `grp-${randomUUID().slice(0, 8)}`;
  const groupeIds: string[] = [];
  let compteur = 0;

  const monter = (creationsParIp = 1000) =>
    creerApplication(creerJournal({ LOG_LEVEL: 'silent' }), (api) => {
      api.use(
        '/groupes',
        routesGroupes(new ServiceGroupes(prisma), prisma, jetonsAcces, {
          creationParIp: creationsParIp,
          ajoutMembreParIp: 1000,
          ajoutMembreParCompte: 1000,
        }),
      );
    });

  beforeAll(() => {
    prisma = preparerBaseDeTest(url);
    app = monter();
  }, 60_000);

  afterAll(async () => {
    await prisma.groupe.deleteMany({ where: { id: { in: groupeIds } } });
    await prisma.utilisateur.deleteMany({ where: { pseudoCle: { startsWith: prefixe } } });
    await prisma.$disconnect();
  });

  /** Compte avec profil créé (sauf `profil: false`) ; rend son id et un jeton d'accès. */
  async function utilisateur({ profil = true } = {}): Promise<{ id: string; jeton: string }> {
    compteur += 1;
    const pseudo = `${prefixe}-${String(compteur)}`;
    const u = await prisma.utilisateur.create({
      data: { pseudo, pseudoCle: pseudo, profilCreeLe: profil ? new Date() : null },
      select: { id: true },
    });
    return { id: u.id, jeton: await jetonsAcces.signer(u.id) };
  }

  async function creer(jeton: string, corps: object, application = app) {
    const res = await request(application)
      .post('/api/v1/groupes')
      .set('Authorization', `Bearer ${jeton}`)
      .send(corps);
    if (res.status === 201) groupeIds.push((res.body as Groupe).id);
    return res;
  }

  it('crée le groupe et fait du créateur son administrateur', async () => {
    const createur = await utilisateur();
    const res = await creer(createur.jeton, { ...VALIDE, nom: '  Tokyo entre amis  ' });
    expect(res.status).toBe(201);
    const groupe = res.body as Groupe;
    expect(groupe).toEqual({ ...VALIDE, id: groupe.id, role: 'ADMIN' });

    const membres = await prisma.membre.findMany({
      where: { groupeId: groupe.id },
      select: { utilisateurId: true, role: true, partiLe: true },
    });
    expect(membres).toEqual([
      { utilisateurId: createur.id, role: RoleMembre.ADMIN, partiLe: null },
    ]);
  });

  it('garde les dates sans heure, sans décalage de fuseau', async () => {
    const { jeton } = await utilisateur();
    const res = await creer(jeton, { ...VALIDE, dateDebut: '2027-12-31', dateFin: '2027-12-31' });
    expect(res.status).toBe(201);
    const groupe = res.body as Groupe;
    expect(groupe).toMatchObject({ dateDebut: '2027-12-31', dateFin: '2027-12-31' });
    const lu = await prisma.groupe.findUniqueOrThrow({ where: { id: groupe.id } });
    expect(lu.dateDebut.toISOString()).toBe('2027-12-31T00:00:00.000Z');
  });

  it('accepte un groupe sans ville et prend l’euro par défaut', async () => {
    const { jeton } = await utilisateur();
    const { ville: _ville, devise: _devise, ...sansVille } = VALIDE;
    const res = await creer(jeton, { ...sansVille, paysCode: 'FR' });
    expect(res.status).toBe(201);
    expect(res.body as Groupe).toMatchObject({ paysCode: 'FR', ville: null, devise: 'EUR' });
    const vide = await creer(jeton, { ...VALIDE, ville: '   ', devise: 'USD' });
    expect(vide.body as Groupe).toMatchObject({ ville: null, devise: 'USD' });
  });

  it('refuse les entrées invalides côté serveur', async () => {
    const { jeton } = await utilisateur();
    for (const corps of [
      {},
      { ...VALIDE, nom: 'ab' },
      { ...VALIDE, nom: '  ab  ' },
      { ...VALIDE, nom: 'a'.repeat(51) },
      { ...VALIDE, paysCode: 'jp' },
      { ...VALIDE, paysCode: 'XX' },
      { ...VALIDE, paysCode: undefined },
      { ...VALIDE, ville: 'a'.repeat(101) },
      { ...VALIDE, dateDebut: '2027-04-01T10:00:00Z' },
      { ...VALIDE, dateDebut: '2027-02-30' },
      { ...VALIDE, dateFin: undefined },
      { ...VALIDE, dateDebut: '2027-04-10', dateFin: '2027-04-09' },
      { ...VALIDE, devise: 'XYZ' },
      { ...VALIDE, devise: 'eur' },
      { ...VALIDE, role: 'MEMBRE' },
      { ...VALIDE, id: randomUUID() },
      { ...VALIDE, membres: [] },
    ]) {
      const res = await creer(jeton, corps);
      expect(res.status, JSON.stringify(corps)).toBe(400);
      expect(erreur(res).code).toBe('ENTREE_INVALIDE');
    }
  });

  it('exige un profil créé', async () => {
    const { jeton } = await utilisateur({ profil: false });
    const res = await creer(jeton, VALIDE);
    expect(res.status).toBe(403);
    expect(erreur(res).code).toBe('PROFIL_REQUIS');
  });

  it('refuse un compte supprimé', async () => {
    const { id, jeton } = await utilisateur();
    await prisma.utilisateur.update({ where: { id }, data: { supprimeLe: new Date() } });
    const res = await creer(jeton, VALIDE);
    expect(res.status).toBe(401);
    expect(erreur(res).code).toBe('SESSION_INVALIDE');
  });

  it('exige d’être connecté', async () => {
    const res = await request(app).post('/api/v1/groupes').send(VALIDE);
    expect(res.status).toBe(401);
    expect(erreur(res).code).toBe('NON_AUTHENTIFIE');
  });

  it('limite le nombre de créations', async () => {
    const limitee = monter(1);
    const { jeton } = await utilisateur();
    expect((await creer(jeton, { nom: 'ab' }, limitee)).status).toBe(400);
    const res = await creer(jeton, VALIDE, limitee);
    expect(res.status).toBe(429);
    expect(erreur(res).code).toBe('TROP_DE_TENTATIVES');
  });
});
