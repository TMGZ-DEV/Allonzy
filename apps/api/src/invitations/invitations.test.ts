// Tests des liens d'invitation (T14.4) sur la base de test (voir test/base-de-test.ts).
import { randomUUID } from 'node:crypto';

import type { AdhesionInvitation, Invitation } from '@allonzy/shared';
import type { Express } from 'express';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { creerApplication } from '../application';
import { JetonsAcces } from '../auth/jetons';
import { type PrismaClient, RoleMembre } from '../base';
import type { CorpsErreur } from '../erreurs';
import { creerJournal } from '../journal';
import { preparerBaseDeTest, urlDeTest } from '../test/base-de-test';
import { routesInvitations } from './routes';
import { empreinteCode, ServiceInvitations } from './service';

const url = urlDeTest();
const SECRET = 'secret-de-test-'.padEnd(48, 'x');
const code = (res: { body: unknown }) => (res.body as CorpsErreur).erreur.code;
const HUIT_JOURS = 8 * 24 * 60 * 60 * 1000;

describe.skipIf(!url)('liens d’invitation (allonzy_test)', () => {
  let prisma: PrismaClient;
  let app: Express;
  /** Application dont l'horloge est avancée de 8 jours (liens expirés). */
  let appPlusTard: Express;
  const jetonsAcces = new JetonsAcces(SECRET);
  const prefixe = `inv-${randomUUID().slice(0, 8)}`;
  const groupeIds: string[] = [];
  let compteur = 0;

  const monter = (service: ServiceInvitations) =>
    creerApplication(creerJournal({ LOG_LEVEL: 'silent' }), (api) => {
      api.use(
        routesInvitations(service, prisma, jetonsAcces, {
          generationParIp: 1000,
          acceptationParIp: 1000,
        }),
      );
    });

  beforeAll(() => {
    prisma = preparerBaseDeTest(url);
    app = monter(new ServiceInvitations(prisma, { urlLiens: 'https://allonzy.exemple/' }));
    appPlusTard = monter(
      new ServiceInvitations(prisma, { maintenant: () => new Date(Date.now() + HUIT_JOURS) }),
    );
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

  /** Groupe dont `admin` est l'administrateur. */
  async function groupe(admin: { id: string }): Promise<string> {
    const g = await prisma.groupe.create({
      data: {
        nom: 'Voyage test',
        paysCode: 'JP',
        devise: 'EUR',
        dateDebut: new Date('2027-04-01'),
        dateFin: new Date('2027-04-10'),
        membres: { create: { utilisateurId: admin.id, role: RoleMembre.ADMIN } },
      },
      select: { id: true },
    });
    groupeIds.push(g.id);
    return g.id;
  }

  const generer = (jeton: string, groupeId: string) =>
    request(app)
      .post(`/api/v1/groupes/${groupeId}/invitation`)
      .set('Authorization', `Bearer ${jeton}`);
  const accepter = (jeton: string, c: string, application = app) =>
    request(application)
      .post(`/api/v1/invitations/${c}/accepter`)
      .set('Authorization', `Bearer ${jeton}`);

  async function nouvelleInvitation() {
    const admin = await utilisateur();
    const groupeId = await groupe(admin);
    const res = await generer(admin.jeton, groupeId).expect(201);
    return { admin, groupeId, invitation: res.body as Invitation };
  }

  const adhesion = (groupeId: string, utilisateurId: string) =>
    prisma.membre.findUnique({ where: { groupeId_utilisateurId: { groupeId, utilisateurId } } });

  it('l’administrateur crée un lien non devinable, valable 7 jours, dont seule l’empreinte est stockée', async () => {
    const avant = Date.now();
    const { groupeId, invitation } = await nouvelleInvitation();
    expect(invitation.code).toMatch(/^[A-Za-z0-9_-]{22}$/);
    expect(invitation.lien).toBe(`https://allonzy.exemple/invitation/${invitation.code}`);
    const duree = new Date(invitation.expireLe).getTime() - avant;
    expect(duree).toBeGreaterThan(7 * 24 * 3600 * 1000 - 60_000);
    expect(duree).toBeLessThanOrEqual(7 * 24 * 3600 * 1000 + 60_000);
    const enBase = await prisma.invitation.findMany({ where: { groupeId } });
    expect(enBase).toHaveLength(1);
    expect(enBase[0]?.empreinte).toBe(empreinteCode(invitation.code));
    expect(JSON.stringify(enBase)).not.toContain(invitation.code);
  });

  it('deux liens successifs ont des codes différents', async () => {
    const { admin, groupeId, invitation } = await nouvelleInvitation();
    const second = (await generer(admin.jeton, groupeId).expect(201)).body as Invitation;
    expect(second.code).not.toBe(invitation.code);
  });

  it('un simple membre ou un non-membre ne peut pas créer de lien', async () => {
    const { groupeId } = await nouvelleInvitation();
    const membre = await utilisateur();
    await prisma.membre.create({ data: { groupeId, utilisateurId: membre.id } });
    expect(code(await generer(membre.jeton, groupeId).expect(403))).toBe('ADMIN_REQUIS');
    const etranger = await utilisateur();
    expect(code(await generer(etranger.jeton, groupeId).expect(403))).toBe('ACCES_REFUSE');
  });

  it('sans session : 401, pour créer comme pour accepter', async () => {
    const { groupeId, invitation } = await nouvelleInvitation();
    await request(app).post(`/api/v1/groupes/${groupeId}/invitation`).expect(401);
    await request(app).post(`/api/v1/invitations/${invitation.code}/accepter`).expect(401);
  });

  it('accepter fait rejoindre le groupe comme simple membre ; recommencer ne change rien', async () => {
    const { groupeId, invitation } = await nouvelleInvitation();
    const invite = await utilisateur();
    const res = await accepter(invite.jeton, invitation.code).expect(200);
    expect(res.body as AdhesionInvitation).toEqual({ groupeId });
    expect(await adhesion(groupeId, invite.id)).toMatchObject({
      role: RoleMembre.MEMBRE,
      partiLe: null,
    });
    await accepter(invite.jeton, invitation.code).expect(200);
    expect(await prisma.membre.count({ where: { groupeId } })).toBe(2);
  });

  it('un ancien membre (parti ou exclu) ne revient pas par un lien', async () => {
    const { groupeId, invitation } = await nouvelleInvitation();
    const ancien = await utilisateur();
    const partiLe = new Date();
    await prisma.membre.create({
      data: {
        groupeId,
        utilisateurId: ancien.id,
        rejointLe: new Date(Date.now() - 60_000),
        partiLe,
      },
    });
    expect(code(await accepter(ancien.jeton, invitation.code).expect(409))).toBe('ANCIEN_MEMBRE');
    expect(await adhesion(groupeId, ancien.id)).toMatchObject({ partiLe });
  });

  it('un lien régénéré est refusé avec un message clair ; le nouveau fonctionne', async () => {
    const { admin, groupeId, invitation } = await nouvelleInvitation();
    const nouveau = (await generer(admin.jeton, groupeId).expect(201)).body as Invitation;
    const invite = await utilisateur();
    const res = await accepter(invite.jeton, invitation.code).expect(410);
    expect(code(res)).toBe('INVITATION_REGENEREE');
    expect((res.body as CorpsErreur).erreur.message).toMatch(/remplacé/);
    expect(await adhesion(groupeId, invite.id)).toBeNull();
    await accepter(invite.jeton, nouveau.code).expect(200);
  });

  it('des régénérations simultanées laissent un seul lien actif (les autres : 409)', async () => {
    const { admin, groupeId } = await nouvelleInvitation();
    const reponses = await Promise.all(
      Array.from({ length: 5 }, () => generer(admin.jeton, groupeId)),
    );
    for (const res of reponses) {
      expect([201, 409]).toContain(res.status);
      if (res.status === 409) expect(code(res)).toBe('INVITATION_EN_COURS');
    }
    expect(reponses.some((res) => res.status === 201)).toBe(true);
    expect(await prisma.invitation.count({ where: { groupeId, remplaceLe: null } })).toBe(1);
  });

  it('un lien expiré est refusé avec un message clair', async () => {
    const { groupeId, invitation } = await nouvelleInvitation();
    const invite = await utilisateur();
    const res = await accepter(invite.jeton, invitation.code, appPlusTard).expect(410);
    expect(code(res)).toBe('INVITATION_EXPIREE');
    expect((res.body as CorpsErreur).erreur.message).toMatch(/expiré/);
    expect(await adhesion(groupeId, invite.id)).toBeNull();
  });

  it('un code inconnu ou mal formé est refusé', async () => {
    const invite = await utilisateur();
    expect(code(await accepter(invite.jeton, 'A'.repeat(22)).expect(404))).toBe(
      'INVITATION_INCONNUE',
    );
    expect(code(await accepter(invite.jeton, 'court').expect(400))).toBe('ENTREE_INVALIDE');
  });

  it('un compte supprimé ne peut pas rejoindre le groupe', async () => {
    const { groupeId, invitation } = await nouvelleInvitation();
    const invite = await utilisateur();
    await prisma.utilisateur.update({ where: { id: invite.id }, data: { supprimeLe: new Date() } });
    await accepter(invite.jeton, invitation.code).expect(401);
    expect(await adhesion(groupeId, invite.id)).toBeNull();
  });

  it('un corps inattendu est refusé', async () => {
    const { invitation } = await nouvelleInvitation();
    const invite = await utilisateur();
    await accepter(invite.jeton, invitation.code).send({ groupeId: randomUUID() }).expect(400);
  });
});

describe.skipIf(!url)('limite de débit des acceptations (allonzy_test)', () => {
  it('refuse en 429 au-delà de la limite par IP, même avec des codes inconnus', async () => {
    const prisma = preparerBaseDeTest(url);
    const jetons = new JetonsAcces(SECRET);
    const app = creerApplication(creerJournal({ LOG_LEVEL: 'silent' }), (api) => {
      api.use(
        routesInvitations(new ServiceInvitations(prisma), prisma, jetons, {
          generationParIp: 1,
          acceptationParIp: 2,
        }),
      );
    });
    const jeton = await jetons.signer(randomUUID());
    const essai = () =>
      request(app)
        .post(`/api/v1/invitations/${'B'.repeat(22)}/accepter`)
        .set('Authorization', `Bearer ${jeton}`);
    await essai().expect(404);
    await essai().expect(404);
    expect(code(await essai().expect(429))).toBe('TROP_DE_TENTATIVES');
    await prisma.$disconnect();
  }, 60_000);
});

describe('lien sans URL_LIENS', () => {
  it('ouvre directement l’app', () => {
    const service = new ServiceInvitations({} as PrismaClient);
    expect(service.lien('abc')).toBe('allonzy://invitation/abc');
  });
});
