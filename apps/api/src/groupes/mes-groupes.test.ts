// Tests de « Mes groupes » (T02.5) sur la base de test (voir test/base-de-test.ts).
import { randomUUID } from 'node:crypto';

import type { Groupe } from '@allonzy/shared';
import type { Express } from 'express';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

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

describe.skipIf(!url)('mes groupes (allonzy_test)', () => {
  let prisma: PrismaClient;
  let app: Express;
  const jetonsAcces = new JetonsAcces(SECRET);
  const prefixe = `mes-${randomUUID().slice(0, 8)}`;
  const groupeIds: string[] = [];
  let compteur = 0;

  beforeAll(() => {
    prisma = preparerBaseDeTest(url);
    app = creerApplication(creerJournal({ LOG_LEVEL: 'silent' }), (api) => {
      api.use('/groupes', routesGroupes(new ServiceGroupes(prisma), prisma, jetonsAcces));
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
      data: { pseudo, pseudoCle: pseudo, profilCreeLe: new Date() },
      select: { id: true },
    });
    return { id: u.id, jeton: await jetonsAcces.signer(u.id) };
  }

  /** Groupe dont `membres` sont membres : [id, rôle, parti ?]. */
  async function groupe(
    nom: string,
    dateDebut: string,
    dateFin: string,
    membres: [string, RoleMembre, boolean?][],
  ): Promise<string> {
    const g = await prisma.groupe.create({
      data: {
        nom,
        paysCode: 'PT',
        ville: 'Lisbonne',
        devise: 'EUR',
        dateDebut: new Date(`${dateDebut}T00:00:00Z`),
        dateFin: new Date(`${dateFin}T00:00:00Z`),
        membres: {
          create: membres.map(([utilisateurId, role, parti]) => ({
            utilisateurId,
            role,
            // Adhésion passée : le départ doit suivre l'arrivée.
            ...(parti && { rejointLe: new Date('2026-01-01'), partiLe: new Date('2026-02-01') }),
          })),
        },
      },
      select: { id: true },
    });
    groupeIds.push(g.id);
    return g.id;
  }

  const lister = (jeton?: string) => {
    const req = request(app).get('/api/v1/groupes');
    return jeton ? req.set('Authorization', `Bearer ${jeton}`) : req;
  };

  it('liste mes groupes actifs avec nom, destination, dates et rôle, par date de début', async () => {
    const moi = await utilisateur();
    const autre = await utilisateur();
    const ete = await groupe('Été', '2027-07-01', '2027-07-10', [
      [autre.id, RoleMembre.ADMIN],
      [moi.id, RoleMembre.MEMBRE],
    ]);
    const hiver = await groupe('Hiver', '2026-01-10', '2026-01-12', [[moi.id, RoleMembre.ADMIN]]);
    await groupe('Quitté', '2027-02-01', '2027-02-05', [
      [autre.id, RoleMembre.ADMIN],
      [moi.id, RoleMembre.MEMBRE, true],
    ]);
    await groupe('Pas le mien', '2027-03-01', '2027-03-05', [[autre.id, RoleMembre.ADMIN]]);

    const res = await lister(moi.jeton);
    expect(res.status).toBe(200);
    expect(res.body).toEqual<Groupe[]>([
      {
        id: hiver,
        nom: 'Hiver',
        paysCode: 'PT',
        ville: 'Lisbonne',
        dateDebut: '2026-01-10',
        dateFin: '2026-01-12',
        devise: 'EUR',
        role: 'ADMIN',
      },
      {
        id: ete,
        nom: 'Été',
        paysCode: 'PT',
        ville: 'Lisbonne',
        dateDebut: '2027-07-01',
        dateFin: '2027-07-10',
        devise: 'EUR',
        role: 'MEMBRE',
      },
    ]);
  });

  it('renvoie une liste vide sans groupe', async () => {
    const seul = await utilisateur();
    const res = await lister(seul.jeton);
    expect(res.status).toBe(200);
    expect(res.body).toEqual([]);
  });

  it('ne liste rien pour un compte supprimé, même avec un jeton encore valide', async () => {
    const parti = await utilisateur();
    await groupe('Avant suppression', '2027-06-01', '2027-06-05', [[parti.id, RoleMembre.ADMIN]]);
    await prisma.utilisateur.update({ where: { id: parti.id }, data: { supprimeLe: new Date() } });
    const res = await lister(parti.jeton);
    expect(res.body).toEqual([]);
  });

  it('exige d’être connecté', async () => {
    const sansJeton = await lister();
    expect(sansJeton.status).toBe(401);
    expect((sansJeton.body as CorpsErreur).erreur.code).toBe('NON_AUTHENTIFIE');
    expect((await lister('jeton-invalide')).status).toBe(401);
  });
});
