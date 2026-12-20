// Tests du nombre de pays visités (T01.4) et de voyages (T01.5) sur la base de test (voir test/base-de-test.ts).
import { randomUUID } from 'node:crypto';

import type { Profil, UtilisateurConnecte } from '@allonzy/shared';
import type { Express } from 'express';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { creerApplication } from '../application';
import { JetonsAcces } from '../auth/jetons';
import { LIMITES_PAR_DEFAUT, routesAuth } from '../auth/routes';
import { ServiceAuth } from '../auth/service';
import { type PrismaClient, RoleMembre } from '../base';
import { creerJournal } from '../journal';
import { preparerBaseDeTest, urlDeTest } from '../test/base-de-test';
import { routesProfil } from './routes';
import { ServiceProfil } from './service';

const url = urlDeTest();
const SECRET = 'secret-de-test-'.padEnd(48, 'x');
/** Horloge du service : le 15 juin 2026 en fin de matinée (UTC). */
const MAINTENANT = new Date('2026-06-15T10:00:00Z');

describe.skipIf(!url)('pays visités et voyages (allonzy_test)', () => {
  let prisma: PrismaClient;
  let app: Express;
  const jetonsAcces = new JetonsAcces(SECRET);
  const prefixe = `pays-${randomUUID().slice(0, 8)}`;
  const groupeIds: string[] = [];
  let compteur = 0;

  beforeAll(() => {
    prisma = preparerBaseDeTest(url);
    const auth = new ServiceAuth({ prisma, jetonsAcces, coutBcrypt: 4 });
    app = creerApplication(creerJournal({ LOG_LEVEL: 'silent' }), (api) => {
      api.use('/auth', routesAuth(auth, jetonsAcces, LIMITES_PAR_DEFAUT));
      api.use(
        '/profil',
        routesProfil(
          new ServiceProfil(prisma, { maintenant: () => MAINTENANT }),
          jetonsAcces,
          1000,
        ),
      );
    });
  }, 60_000);

  afterAll(async () => {
    await prisma.groupe.deleteMany({ where: { id: { in: groupeIds } } });
    await prisma.utilisateur.deleteMany({ where: { pseudoCle: { startsWith: prefixe } } });
    await prisma.$disconnect();
  });

  async function utilisateur(): Promise<{ id: string; jeton: string }> {
    compteur += 1;
    const pseudo = `${prefixe}-u${String(compteur)}`;
    const u = await prisma.utilisateur.create({
      data: {
        pseudo,
        pseudoCle: pseudo,
        email: `${pseudo}@exemple.test`,
        profilCreeLe: new Date(),
      },
      select: { id: true },
    });
    return { id: u.id, jeton: await jetonsAcces.signer(u.id) };
  }

  /** Groupe d'un seul membre, du `dateDebut` au `dateFin`, quitté à `partiLe` s'il est donné. */
  async function voyage(
    utilisateurId: string,
    paysCode: string,
    dateDebut: string,
    dateFin: string,
    partiLe?: string,
  ): Promise<void> {
    const g = await prisma.groupe.create({
      data: {
        nom: `Voyage ${paysCode}`,
        paysCode,
        devise: 'EUR',
        dateDebut: new Date(`${dateDebut}T00:00:00Z`),
        dateFin: new Date(`${dateFin}T00:00:00Z`),
        membres: {
          create: {
            utilisateurId,
            role: RoleMembre.ADMIN,
            // Adhésion passée : le départ doit suivre l'arrivée.
            rejointLe: new Date('2020-01-01T00:00:00Z'),
            ...(partiLe && { partiLe: new Date(partiLe) }),
          },
        },
      },
      select: { id: true },
    });
    groupeIds.push(g.id);
  }

  const lire = async (jeton: string) =>
    (await request(app).get('/api/v1/profil').set('Authorization', `Bearer ${jeton}`).expect(200))
      .body as Profil;

  it('vaut zéro sans voyage terminé', async () => {
    const moi = await utilisateur();
    await voyage(moi.id, 'FR', '2026-07-01', '2026-07-10');
    expect(await lire(moi.jeton)).toMatchObject({ paysVisites: 0, voyages: 0 });
  });

  it('compte les pays distincts des voyages terminés, sans doublon', async () => {
    const moi = await utilisateur();
    const autre = await utilisateur();
    await voyage(moi.id, 'JP', '2026-06-01', '2026-06-10');
    await voyage(moi.id, 'JP', '2026-02-20', '2026-03-01'); // même pays : compté une fois
    await voyage(moi.id, 'IT', '2026-06-12', '2026-06-14'); // fini hier
    await voyage(moi.id, 'ES', '2026-06-13', '2026-06-15'); // finit aujourd'hui : pas terminé
    await voyage(moi.id, 'FR', '2026-08-01', '2026-08-10'); // à venir
    await voyage(autre.id, 'US', '2026-01-01', '2026-01-10'); // pas le mien
    // Trois voyages terminés (deux au Japon), dans deux pays.
    expect(await lire(moi.jeton)).toMatchObject({ paysVisites: 2, voyages: 3 });
  });

  it('ne compte pas un groupe quitté avant la fin du voyage', async () => {
    const moi = await utilisateur();
    await voyage(moi.id, 'DE', '2026-05-01', '2026-05-10', '2026-05-05T09:00:00Z');
    await voyage(moi.id, 'GR', '2026-05-01', '2026-05-10', '2026-05-10T18:00:00Z'); // dernier jour
    await voyage(moi.id, 'PT', '2026-05-01', '2026-05-10', '2026-05-11T00:00:00Z'); // après la fin
    expect(await lire(moi.jeton)).toMatchObject({ paysVisites: 1, voyages: 1 });
  });

  it('se met à jour après un nouveau voyage terminé, et figure dans /auth/moi', async () => {
    const moi = await utilisateur();
    await voyage(moi.id, 'JP', '2020-03-01', '2020-03-10');
    expect(await lire(moi.jeton)).toMatchObject({ paysVisites: 1, voyages: 1 });
    await voyage(moi.id, 'MA', '2020-04-01', '2020-04-10');
    expect(await lire(moi.jeton)).toMatchObject({ paysVisites: 2, voyages: 2 });
    const res = await request(app)
      .get('/api/v1/auth/moi')
      .set('Authorization', `Bearer ${moi.jeton}`)
      .expect(200);
    expect(res.body as UtilisateurConnecte).toMatchObject({ paysVisites: 2, voyages: 2 });
  });

  it('refuse un appel sans authentification', async () => {
    await request(app).get('/api/v1/profil').expect(401);
  });
});
