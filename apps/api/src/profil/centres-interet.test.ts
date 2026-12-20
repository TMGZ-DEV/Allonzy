// Tests des centres d'intérêts du profil (T01.3) sur la base de test.
import { randomUUID } from 'node:crypto';

import type { Express } from 'express';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import type { ExportDonnees, Profil, UtilisateurConnecte } from '@allonzy/shared';

import { creerApplication } from '../application';
import { JetonsAcces } from '../auth/jetons';
import { routesAuth } from '../auth/routes';
import { ServiceAuth } from '../auth/service';
import type { PrismaClient } from '../base';
import type { CorpsErreur } from '../erreurs';
import { creerJournal } from '../journal';
import { preparerBaseDeTest, urlDeTest } from '../test/base-de-test';
import { routesProfil } from './routes';
import { ServiceProfil } from './service';

const url = urlDeTest();
const SECRET = 'secret-de-test-'.padEnd(48, 'x');
const code = (res: { body: unknown }) => (res.body as CorpsErreur).erreur.code;

describe.skipIf(!url)('centres d’intérêts du profil (allonzy_test)', () => {
  let prisma: PrismaClient;
  let app: Express;
  const jetonsAcces = new JetonsAcces(SECRET);
  const prefixe = `ci-${randomUUID().slice(0, 8)}`;
  const ids: string[] = [];
  let compteur = 0;

  beforeAll(() => {
    prisma = preparerBaseDeTest(url);
    app = creerApplication(creerJournal({ LOG_LEVEL: 'silent' }), (api) => {
      api.use('/profil', routesProfil(new ServiceProfil(prisma), jetonsAcces, 1000));
      api.use(
        '/auth',
        routesAuth(new ServiceAuth({ prisma, jetonsAcces, coutBcrypt: 4 }), jetonsAcces),
      );
    });
  }, 60_000);

  afterAll(async () => {
    await prisma.utilisateur.deleteMany({ where: { id: { in: ids } } });
    await prisma.$disconnect();
  });

  async function compte(): Promise<{ id: string; pseudo: string; jeton: string }> {
    compteur += 1;
    const pseudo = `${prefixe}-${String(compteur)}`;
    const u = await prisma.utilisateur.create({
      data: {
        pseudo,
        pseudoCle: pseudo.toLowerCase(),
        email: `${pseudo}@exemple.fr`,
        profilCreeLe: new Date(),
      },
      select: { id: true },
    });
    ids.push(u.id);
    return { id: u.id, pseudo, jeton: await jetonsAcces.signer(u.id) };
  }

  const auth = (jeton: string) => ({ Authorization: `Bearer ${jeton}` });
  const choisir = (jeton: string, corps: object) =>
    request(app).put('/api/v1/profil/centres-interet').set(auth(jeton)).send(corps);
  const lire = async (jeton: string) =>
    (await request(app).get('/api/v1/profil').set(auth(jeton)).expect(200)).body as Profil;

  it('part d’une liste vide', async () => {
    const moi = await compte();
    expect((await lire(moi.jeton)).centresInteret).toEqual([]);
  });

  it('enregistre plusieurs centres, sans doublon et dans l’ordre de la liste', async () => {
    const moi = await compte();
    const res = await choisir(moi.jeton, {
      centresInteret: ['sport', 'culture', 'sport', 'nature'],
    }).expect(200);
    expect((res.body as Profil).centresInteret).toEqual(['culture', 'nature', 'sport']);
    expect((await lire(moi.jeton)).centresInteret).toEqual(['culture', 'nature', 'sport']);
    const utilisateur = (
      await request(app).get('/api/v1/auth/moi').set(auth(moi.jeton)).expect(200)
    ).body as UtilisateurConnecte;
    expect(utilisateur.centresInteret).toEqual(['culture', 'nature', 'sport']);
  });

  it('remplace la sélection à tout moment, jusqu’à la vider', async () => {
    const moi = await compte();
    await choisir(moi.jeton, { centresInteret: ['plage', 'fete'] }).expect(200);
    await choisir(moi.jeton, { centresInteret: ['gastronomie'] }).expect(200);
    expect((await lire(moi.jeton)).centresInteret).toEqual(['gastronomie']);
    await choisir(moi.jeton, { centresInteret: [] }).expect(200);
    expect((await lire(moi.jeton)).centresInteret).toEqual([]);
  });

  it('garde les centres quand le profil est modifié', async () => {
    const moi = await compte();
    await choisir(moi.jeton, { centresInteret: ['musique'] }).expect(200);
    const res = await request(app)
      .put('/api/v1/profil')
      .set(auth(moi.jeton))
      .send({ pseudo: moi.pseudo, bio: 'Hello' })
      .expect(200);
    expect(res.body as Profil).toEqual({
      pseudo: moi.pseudo,
      prenom: null,
      bio: 'Hello',
      centresInteret: ['musique'],
      paysVisites: 0,
      voyages: 0,
    });
  });

  it('refuse une entrée invalide sans rien changer', async () => {
    const moi = await compte();
    await choisir(moi.jeton, { centresInteret: ['culture'] }).expect(200);
    for (const corps of [
      {},
      { centresInteret: 'culture' },
      { centresInteret: ['inconnu'] },
      { centresInteret: [42] },
      { centresInteret: Array.from({ length: 25 }, () => 'culture') },
      { centresInteret: ['culture'], autre: true },
    ]) {
      const res = await choisir(moi.jeton, corps);
      expect(res.status, JSON.stringify(corps)).toBe(400);
      expect(code(res)).toBe('ENTREE_INVALIDE');
    }
    expect((await lire(moi.jeton)).centresInteret).toEqual(['culture']);
  });

  it('refuse un utilisateur non connecté ou supprimé', async () => {
    await request(app)
      .put('/api/v1/profil/centres-interet')
      .send({ centresInteret: ['culture'] })
      .expect(401);
    const moi = await compte();
    await prisma.utilisateur.update({ where: { id: moi.id }, data: { supprimeLe: new Date() } });
    const res = await choisir(moi.jeton, { centresInteret: ['culture'] });
    expect(res.status).toBe(401);
  });

  it('a son propre compteur d’essais, séparé de celui des pseudos', async () => {
    const serre = creerApplication(creerJournal({ LOG_LEVEL: 'silent' }), (api) => {
      api.use('/profil', routesProfil(new ServiceProfil(prisma), jetonsAcces, 1));
    });
    const moi = await compte();
    await request(serre)
      .put('/api/v1/profil')
      .set(auth(moi.jeton))
      .send({ pseudo: moi.pseudo })
      .expect(200);
    const envoyer = () =>
      request(serre)
        .put('/api/v1/profil/centres-interet')
        .set(auth(moi.jeton))
        .send({ centresInteret: ['culture'] });
    await envoyer().expect(200);
    await envoyer().expect(429);
  });

  it('figure dans l’export et s’efface avec le compte', async () => {
    const moi = await compte();
    await choisir(moi.jeton, { centresInteret: ['randonnee'] }).expect(200);
    const exporte = await request(app)
      .get('/api/v1/profil/export')
      .set(auth(moi.jeton))
      .expect(200);
    expect((JSON.parse(exporte.text) as ExportDonnees).compte.centresInteret).toEqual([
      'randonnee',
    ]);
    await request(app).delete('/api/v1/profil').set(auth(moi.jeton)).expect(204);
    const ligne = await prisma.utilisateur.findUniqueOrThrow({ where: { id: moi.id } });
    expect(ligne.centresInteret).toEqual([]);
  });
});
