// Tests du contrôle d'accès aux groupes sur la base de test (voir test/base-de-test.ts).
import { randomUUID } from 'node:crypto';

import type { Express } from 'express';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { creerApplication } from '../application';
import { JetonsAcces } from '../auth/jetons';
import { exigerAuthentification } from '../auth/routes';
import { type PrismaClient, RoleMembre } from '../base';
import type { CorpsErreur } from '../erreurs';
import { creerJournal } from '../journal';
import { preparerBaseDeTest, urlDeTest } from '../test/base-de-test';
import { exigerAdmin, exigerMembre, membreCourant } from './acces';

const url = urlDeTest();
const SECRET = 'secret-de-test-'.padEnd(48, 'x');
const jetonsAcces = new JetonsAcces(SECRET);

const erreur = (res: { body: unknown }) => (res.body as CorpsErreur).erreur;

describe.skipIf(!url)('contrôle d’accès aux groupes (allonzy_test)', () => {
  let prisma: PrismaClient;
  let app: Express;
  const prefixe = `acces-${randomUUID().slice(0, 8)}`;
  const groupeIds: string[] = [];
  let compteur = 0;

  beforeAll(() => {
    prisma = preparerBaseDeTest(url);
    const auth = exigerAuthentification(jetonsAcces);
    // Routes factices : lecture réservée aux membres, action réservée à l'admin.
    app = creerApplication(creerJournal({ LOG_LEVEL: 'silent' }), (api) => {
      api.get('/groupes/:groupeId/lecture', auth, exigerMembre(prisma), (_req, res) => {
        res.json(membreCourant(res));
      });
      api.post('/groupes/:groupeId/action-admin', auth, exigerAdmin(prisma), (_req, res) => {
        res.json(membreCourant(res));
      });
    });
  }, 60_000);

  afterAll(async () => {
    await prisma.groupe.deleteMany({ where: { id: { in: groupeIds } } });
    await prisma.utilisateur.deleteMany({ where: { pseudoCle: { startsWith: prefixe } } });
    await prisma.$disconnect();
  });

  async function utilisateur(): Promise<{ id: string; jeton: string }> {
    compteur += 1;
    const pseudo = `${prefixe}-${String(compteur)}`;
    const u = await prisma.utilisateur.create({
      data: { pseudo, pseudoCle: pseudo },
      select: { id: true },
    });
    return { id: u.id, jeton: await jetonsAcces.signer(u.id) };
  }

  async function groupe(): Promise<string> {
    const g = await prisma.groupe.create({
      data: {
        nom: 'Voyage test',
        paysCode: 'JP',
        devise: 'EUR',
        dateDebut: new Date('2027-04-01'),
        dateFin: new Date('2027-04-10'),
      },
      select: { id: true },
    });
    groupeIds.push(g.id);
    return g.id;
  }

  async function membre(groupeId: string, role: RoleMembre = RoleMembre.MEMBRE) {
    const u = await utilisateur();
    await prisma.membre.create({ data: { groupeId, utilisateurId: u.id, role } });
    return u;
  }

  const lire = (groupeId: string, jeton?: string) => {
    const req = request(app).get(`/api/v1/groupes/${groupeId}/lecture`);
    return jeton ? req.set('Authorization', `Bearer ${jeton}`) : req;
  };
  const agir = (groupeId: string, jeton?: string) => {
    const req = request(app).post(`/api/v1/groupes/${groupeId}/action-admin`);
    return jeton ? req.set('Authorization', `Bearer ${jeton}`) : req;
  };

  it('non connecté : 401, sur une route membre comme sur une route admin', async () => {
    const g = await groupe();
    expect(erreur(await lire(g).expect(401)).code).toBe('NON_AUTHENTIFIE');
    expect(erreur(await agir(g).expect(401)).code).toBe('NON_AUTHENTIFIE');
    await lire(g, 'jeton-invalide').expect(401);
  });

  it('non-membre : 403, même réponse que le groupe existe ou non', async () => {
    const g = await groupe();
    await membre(g, RoleMembre.ADMIN);
    const etranger = await utilisateur();
    const existant = await lire(g, etranger.jeton).expect(403);
    const inexistant = await lire(randomUUID(), etranger.jeton).expect(403);
    expect(erreur(existant).code).toBe('ACCES_REFUSE');
    expect(erreur(inexistant).code).toBe(erreur(existant).code);
    expect(erreur(inexistant).message).toBe(erreur(existant).message);
    await agir(g, etranger.jeton).expect(403);
  });

  it('membre d’un autre groupe : 403', async () => {
    const [g1, g2] = [await groupe(), await groupe()];
    const m = await membre(g1, RoleMembre.ADMIN);
    await lire(g2, m.jeton).expect(403);
    await agir(g2, m.jeton).expect(403);
  });

  it('membre actif : accès en lecture, adhésion exposée à la route', async () => {
    const g = await groupe();
    const m = await membre(g);
    const res = await lire(g, m.jeton).expect(200);
    expect(res.body).toMatchObject({ groupeId: g, role: 'MEMBRE' });
  });

  it('membre non admin sur une action admin : 403', async () => {
    const g = await groupe();
    const m = await membre(g);
    expect(erreur(await agir(g, m.jeton).expect(403)).code).toBe('ADMIN_REQUIS');
  });

  it('admin : accès aux actions admin', async () => {
    const g = await groupe();
    const a = await membre(g, RoleMembre.ADMIN);
    expect((await agir(g, a.jeton).expect(200)).body).toMatchObject({ role: 'ADMIN' });
  });

  it('membre parti (partiLe renseigné) : plus aucun accès, même ancien admin', async () => {
    const g = await groupe();
    const m = await membre(g);
    const a = await membre(g, RoleMembre.ADMIN);
    await prisma.membre.updateMany({
      where: { groupeId: g, utilisateurId: { in: [m.id, a.id] } },
      data: { partiLe: new Date() },
    });
    await lire(g, m.jeton).expect(403);
    await lire(g, a.jeton).expect(403);
    await agir(g, a.jeton).expect(403);
  });

  it('compte supprimé : plus d’accès avec un jeton encore valide', async () => {
    const g = await groupe();
    const m = await membre(g);
    await prisma.utilisateur.update({ where: { id: m.id }, data: { supprimeLe: new Date() } });
    await lire(g, m.jeton).expect(403);
  });

  it('identifiant de groupe mal formé : 400 sans erreur interne', async () => {
    const m = await utilisateur();
    const res = await lire('pas-un-uuid', m.jeton).expect(400);
    expect(erreur(res).code).toBe('ENTREE_INVALIDE');
  });
});
