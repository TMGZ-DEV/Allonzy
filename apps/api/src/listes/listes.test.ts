// Tests de la liste commune d'un groupe (T06.3) sur la base de test (voir test/base-de-test.ts).
import { randomUUID } from 'node:crypto';

import type { ListeCommune } from '@allonzy/shared';
import type { Express } from 'express';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { creerApplication } from '../application';
import { JetonsAcces } from '../auth/jetons';
import { type PrismaClient, RoleMembre } from '../base';
import type { CorpsErreur } from '../erreurs';
import { creerJournal } from '../journal';
import { preparerBaseDeTest, urlDeTest } from '../test/base-de-test';
import { routesListes } from './routes';
import { ServiceListes } from './service';

const url = urlDeTest();
const SECRET = 'secret-de-test-'.padEnd(48, 'x');
const code = (res: { body: unknown }) => (res.body as CorpsErreur).erreur.code;

describe.skipIf(!url)('liste commune d’un groupe (allonzy_test)', () => {
  let prisma: PrismaClient;
  let app: Express;
  const jetonsAcces = new JetonsAcces(SECRET);
  const prefixe = `liste-${randomUUID().slice(0, 8)}`;
  const groupeIds: string[] = [];
  let compteur = 0;

  beforeAll(() => {
    prisma = preparerBaseDeTest(url);
    app = creerApplication(creerJournal({ LOG_LEVEL: 'silent' }), (api) => {
      api.use(routesListes(new ServiceListes(prisma), prisma, jetonsAcces));
    });
  }, 60_000);

  afterAll(async () => {
    await prisma.groupe.deleteMany({ where: { id: { in: groupeIds } } });
    await prisma.utilisateur.deleteMany({ where: { pseudoCle: { startsWith: prefixe } } });
    await prisma.$disconnect();
  });

  interface Compte {
    id: string;
    jeton: string;
  }

  async function utilisateur(): Promise<Compte> {
    compteur += 1;
    const pseudo = `${prefixe}-U${String(compteur)}`;
    const u = await prisma.utilisateur.create({
      data: { pseudo, pseudoCle: pseudo.toLowerCase(), profilCreeLe: new Date() },
      select: { id: true },
    });
    return { id: u.id, jeton: await jetonsAcces.signer(u.id) };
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

  const lire = (jeton: string, groupeId: string) =>
    request(app).get(`/api/v1/groupes/${groupeId}/liste`).set('Authorization', `Bearer ${jeton}`);

  it('associe une seule liste au groupe, la même pour tous ses membres', async () => {
    const [admin, membre] = [await utilisateur(), await utilisateur()];
    const g = await groupe([admin, membre]);

    const premiere = await lire(admin.jeton, g);
    expect(premiere.status).toBe(200);
    const liste = premiere.body as ListeCommune;
    expect(liste).toEqual({ id: expect.any(String) as string, groupeId: g, creeLe: liste.creeLe });
    expect(new Date(liste.creeLe).toISOString()).toBe(liste.creeLe);

    // Un simple membre lit la même liste que l'administrateur.
    const vueMembre = await lire(membre.jeton, g);
    expect(vueMembre.status).toBe(200);
    expect(vueMembre.body).toEqual(liste);
    expect(await prisma.listeCommune.count({ where: { groupeId: g } })).toBe(1);
  });

  it('crée une seule liste quand deux premières lectures arrivent ensemble', async () => {
    const [a, b] = [await utilisateur(), await utilisateur()];
    const g = await groupe([a, b]);
    const [ra, rb] = await Promise.all([lire(a.jeton, g), lire(b.jeton, g)]);
    expect([ra.status, rb.status]).toEqual([200, 200]);
    expect((ra.body as ListeCommune).id).toBe((rb.body as ListeCommune).id);
    expect(await prisma.listeCommune.count({ where: { groupeId: g } })).toBe(1);
  });

  it('donne à chaque groupe sa propre liste', async () => {
    const a = await utilisateur();
    const [g1, g2] = [await groupe([a]), await groupe([a])];
    const l1 = (await lire(a.jeton, g1)).body as ListeCommune;
    const l2 = (await lire(a.jeton, g2)).body as ListeCommune;
    expect(l1.id).not.toBe(l2.id);
  });

  it('réserve la liste aux membres actifs du groupe', async () => {
    const [a, etranger, parti] = [await utilisateur(), await utilisateur(), await utilisateur()];
    const g = await groupe([a], [parti]);
    for (const intrus of [etranger, parti]) {
      const res = await lire(intrus.jeton, g);
      expect(res.status).toBe(403);
      expect(code(res)).toBe('ACCES_REFUSE');
    }
    expect((await request(app).get(`/api/v1/groupes/${g}/liste`)).status).toBe(401);
    expect(code(await lire(a.jeton, 'pas-un-uuid'))).toBe('ENTREE_INVALIDE');
    // Aucun refus ne crée de liste.
    expect(await prisma.listeCommune.count({ where: { groupeId: g } })).toBe(0);
  });

  it('supprime la liste avec son groupe', async () => {
    const a = await utilisateur();
    const g = await groupe([a]);
    const { id } = (await lire(a.jeton, g)).body as ListeCommune;
    await prisma.groupe.delete({ where: { id: g } });
    expect(await prisma.listeCommune.findUnique({ where: { id } })).toBeNull();
  });
});
