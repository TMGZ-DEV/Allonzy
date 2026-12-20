// Tests de la lecture et de la modification du profil (T01.6) sur la base de test.
import { randomUUID } from 'node:crypto';

import type { Express } from 'express';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import type { MembreGroupe, Profil } from '@allonzy/shared';

import { creerApplication } from '../application';
import { JetonsAcces } from '../auth/jetons';
import { type PrismaClient, RoleMembre } from '../base';
import type { CorpsErreur } from '../erreurs';
import { routesGroupes } from '../groupes/routes';
import { ServiceGroupes } from '../groupes/service';
import { creerJournal } from '../journal';
import { preparerBaseDeTest, urlDeTest } from '../test/base-de-test';
import { routesProfil } from './routes';
import { ServiceProfil } from './service';

const url = urlDeTest();
const SECRET = 'secret-de-test-'.padEnd(48, 'x');
const code = (res: { body: unknown }) => (res.body as CorpsErreur).erreur.code;

describe.skipIf(!url)('lecture et modification du profil (allonzy_test)', () => {
  let prisma: PrismaClient;
  let app: Express;
  const jetonsAcces = new JetonsAcces(SECRET);
  const prefixe = `mod-${randomUUID().slice(0, 8)}`;
  const ids: string[] = [];
  const groupeIds: string[] = [];
  let compteur = 0;

  const monter = (essaisParIp: number) =>
    creerApplication(creerJournal({ LOG_LEVEL: 'silent' }), (api) => {
      api.use('/profil', routesProfil(new ServiceProfil(prisma), jetonsAcces, essaisParIp));
      api.use(
        '/groupes',
        routesGroupes(new ServiceGroupes(prisma), prisma, jetonsAcces, {
          creationParIp: 1000,
          ajoutMembreParIp: 1000,
          ajoutMembreParCompte: 1000,
        }),
      );
    });

  beforeAll(() => {
    prisma = preparerBaseDeTest(url);
    app = monter(1000);
  }, 60_000);

  afterAll(async () => {
    await prisma.groupe.deleteMany({ where: { id: { in: groupeIds } } });
    await prisma.utilisateur.deleteMany({ where: { id: { in: ids } } });
    await prisma.$disconnect();
  });

  interface Compte {
    id: string;
    pseudo: string;
    jeton: string;
  }

  async function compte({ profil = true } = {}): Promise<Compte> {
    compteur += 1;
    const pseudo = `${prefixe}-${String(compteur)}`;
    const u = await prisma.utilisateur.create({
      data: {
        pseudo,
        pseudoCle: pseudo.toLowerCase(),
        prenom: 'Léa',
        bio: 'Toujours partante.',
        profilCreeLe: profil ? new Date() : null,
      },
      select: { id: true },
    });
    ids.push(u.id);
    return { id: u.id, pseudo, jeton: await jetonsAcces.signer(u.id) };
  }

  const lire = (jeton: string) =>
    request(app).get('/api/v1/profil').set('Authorization', `Bearer ${jeton}`);
  const modifier = (jeton: string, corps: object, application = app) =>
    request(application).put('/api/v1/profil').set('Authorization', `Bearer ${jeton}`).send(corps);

  it('affiche le pseudo, le prénom et la bio', async () => {
    const moi = await compte();
    const res = await lire(moi.jeton).expect(200);
    expect(res.body as Profil).toEqual({
      pseudo: moi.pseudo,
      prenom: 'Léa',
      bio: 'Toujours partante.',
      centresInteret: [],
      paysVisites: 0,
      voyages: 0,
    });
  });

  it('modifie les champs, nettoyés comme à la création', async () => {
    const moi = await compte();
    const pseudo = `${prefixe}-neuf`;
    const res = await modifier(moi.jeton, { pseudo: ` ${pseudo} `, prenom: ' Zoé ', bio: '  ' });
    expect(res.status).toBe(200);
    const attendu = {
      pseudo,
      prenom: 'Zoé',
      bio: null,
      centresInteret: [],
      paysVisites: 0,
      voyages: 0,
    };
    expect(res.body as Profil).toEqual(attendu);
    expect((await lire(moi.jeton).expect(200)).body as Profil).toEqual(attendu);
  });

  it('efface le prénom et la bio absents (remplacement complet)', async () => {
    const moi = await compte();
    const res = await modifier(moi.jeton, { pseudo: moi.pseudo }).expect(200);
    expect(res.body as Profil).toEqual({
      pseudo: moi.pseudo,
      prenom: null,
      bio: null,
      centresInteret: [],
      paysVisites: 0,
      voyages: 0,
    });
  });

  it('accepte de changer seulement les majuscules de son propre pseudo', async () => {
    const moi = await compte();
    const res = await modifier(moi.jeton, { pseudo: moi.pseudo.toUpperCase() }).expect(200);
    expect((res.body as Profil).pseudo).toBe(moi.pseudo.toUpperCase());
  });

  it('refuse un pseudo déjà pris avec un message clair, sans rien changer', async () => {
    const autre = await compte();
    const moi = await compte();
    const res = await modifier(moi.jeton, {
      pseudo: autre.pseudo.toUpperCase(),
      prenom: 'Autre',
    }).expect(409);
    expect(code(res)).toBe('PSEUDO_PRIS');
    expect((res.body as CorpsErreur).erreur.message).toBe(
      'Ce pseudo est déjà pris, choisis-en un autre.',
    );
    expect((await lire(moi.jeton)).body as Profil).toMatchObject({
      pseudo: moi.pseudo,
      prenom: 'Léa',
    });
  });

  it('refuse les entrées invalides avec les règles de la création', async () => {
    const moi = await compte();
    for (const corps of [
      {},
      { pseudo: 'ab' },
      { pseudo: 'a'.repeat(31) },
      { pseudo: 'ana b' },
      { pseudo: moi.pseudo, prenom: 'a'.repeat(51) },
      { pseudo: moi.pseudo, bio: 'a'.repeat(161) },
      { pseudo: moi.pseudo, profilCreeLe: null },
      { pseudo: moi.pseudo, email: 'autre@exemple.test' },
      { pseudo: moi.pseudo, supprimeLe: new Date().toISOString() },
    ]) {
      const res = await modifier(moi.jeton, corps).expect(400);
      expect(code(res)).toBe('ENTREE_INVALIDE');
    }
    expect((await lire(moi.jeton)).body as Profil).toMatchObject({ pseudo: moi.pseudo });
  });

  it('refuse la modification tant que le profil n’est pas créé', async () => {
    const moi = await compte({ profil: false });
    const res = await modifier(moi.jeton, { pseudo: `${prefixe}-tot` }).expect(409);
    expect(code(res)).toBe('PROFIL_NON_CREE');
  });

  it('refuse un compte supprimé', async () => {
    const moi = await compte();
    await prisma.utilisateur.update({ where: { id: moi.id }, data: { supprimeLe: new Date() } });
    expect(code(await lire(moi.jeton).expect(401))).toBe('SESSION_INVALIDE');
    expect(code(await modifier(moi.jeton, { pseudo: moi.pseudo }).expect(401))).toBe(
      'SESSION_INVALIDE',
    );
  });

  it('exige d’être connecté', async () => {
    expect(code(await request(app).get('/api/v1/profil').expect(401))).toBe('NON_AUTHENTIFIE');
    const res = await request(app)
      .put('/api/v1/profil')
      .send({ pseudo: `${prefixe}-x` });
    expect(res.status).toBe(401);
    expect(code(res)).toBe('NON_AUTHENTIFIE');
  });

  it('limite le nombre d’essais de modification', async () => {
    const limitee = monter(1);
    const moi = await compte();
    await modifier(moi.jeton, { pseudo: 'ab' }, limitee).expect(400);
    expect(code(await modifier(moi.jeton, { pseudo: 'ab' }, limitee).expect(429))).toBe(
      'TROP_DE_TENTATIVES',
    );
  });

  it('les autres membres du groupe voient le nouveau pseudo à leur prochain affichage', async () => {
    const admin = await compte();
    const moi = await compte();
    const g = await prisma.groupe.create({
      data: {
        nom: 'Voyage test',
        paysCode: 'JP',
        devise: 'EUR',
        dateDebut: new Date('2027-04-01'),
        dateFin: new Date('2027-04-10'),
        membres: {
          create: [
            { utilisateurId: admin.id, role: RoleMembre.ADMIN },
            { utilisateurId: moi.id, role: RoleMembre.MEMBRE },
          ],
        },
      },
      select: { id: true },
    });
    groupeIds.push(g.id);
    const pseudo = `${prefixe}-renomme`;
    await modifier(moi.jeton, { pseudo }).expect(200);
    const res = await request(app)
      .get(`/api/v1/groupes/${g.id}/membres`)
      .set('Authorization', `Bearer ${admin.jeton}`)
      .expect(200);
    const pseudos = (res.body as MembreGroupe[]).map((m) => m.pseudo);
    expect(pseudos).toContain(pseudo);
    expect(pseudos).not.toContain(moi.pseudo);
  });
});
