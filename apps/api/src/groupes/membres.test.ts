// Tests de l'ajout (T02.2), de la liste (T02.4), du retrait (T02.3) des membres, du départ (T02.6)
// et du transfert du rôle d'administrateur (T02.7),
// sur la base de test (voir test/base-de-test.ts).
import { randomUUID } from 'node:crypto';

import type { MembreAjoute, MembreGroupe } from '@allonzy/shared';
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
import { ServiceDepenses } from '../depenses/service';
import { ServiceGroupes } from './service';

const url = urlDeTest();
const SECRET = 'secret-de-test-'.padEnd(48, 'x');
/** Adhésion passée : arrivée et départ dans le passé (le départ suit l'arrivée). */
const PASSE = { rejointLe: new Date('2026-01-01'), partiLe: new Date('2026-02-01') };
const code = (res: { body: unknown }) => (res.body as CorpsErreur).erreur.code;

describe.skipIf(!url)('ajout d’un membre par pseudo (allonzy_test)', () => {
  let prisma: PrismaClient;
  let app: Express;
  const jetonsAcces = new JetonsAcces(SECRET);
  const prefixe = `mbr-${randomUUID().slice(0, 8)}`;
  const groupeIds: string[] = [];
  /** Signaux temps réel émis par le service : [groupeId, utilisateurId]. */
  const signaux: [string, string][] = [];
  /** Retraits signalés au temps réel : [groupeId, utilisateurId]. */
  const retraits: [string, string][] = [];
  const photosEffacees: [string, string][] = [];
  let compteur = 0;

  beforeAll(() => {
    prisma = preparerBaseDeTest(url);
    const service = new ServiceGroupes(prisma, {
      surMembreAjoute: (groupeId, utilisateurId) => signaux.push([groupeId, utilisateurId]),
      surMembreRetire: (groupeId, utilisateurId) => retraits.push([groupeId, utilisateurId]),
      effacerPhotoGalerie: (groupeId, cle) => {
        photosEffacees.push([groupeId, cle]);
        return Promise.resolve();
      },
    });
    app = monter(service, 1000);
    appLimitee = monter(service, 2);
  }, 60_000);

  let appLimitee: Express;
  const monter = (service: ServiceGroupes, ajoutMembreParCompte: number) =>
    creerApplication(creerJournal({ LOG_LEVEL: 'silent' }), (api) => {
      api.use(
        '/groupes',
        routesGroupes(service, prisma, jetonsAcces, {
          creationParIp: 1000,
          ajoutMembreParIp: 1000,
          ajoutMembreParCompte,
        }),
      );
    });

  afterAll(async () => {
    await prisma.groupe.deleteMany({ where: { id: { in: groupeIds } } });
    await prisma.utilisateur.deleteMany({ where: { pseudoCle: { startsWith: prefixe } } });
    await prisma.$disconnect();
  });

  interface Compte {
    id: string;
    pseudo: string;
    jeton: string;
  }

  async function utilisateur({ profil = true, supprime = false } = {}): Promise<Compte> {
    compteur += 1;
    const pseudo = `${prefixe}-U${String(compteur)}`;
    const u = await prisma.utilisateur.create({
      data: {
        pseudo,
        pseudoCle: pseudo.toLowerCase(),
        profilCreeLe: profil ? new Date() : null,
        supprimeLe: supprime ? new Date() : null,
      },
      select: { id: true },
    });
    return { id: u.id, pseudo, jeton: await jetonsAcces.signer(u.id) };
  }

  async function groupe(admin: Compte): Promise<string> {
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

  const ajouter = (jeton: string, groupeId: string, corps: object, application = app) =>
    request(application)
      .post(`/api/v1/groupes/${groupeId}/membres`)
      .set('Authorization', `Bearer ${jeton}`)
      .send(corps);

  const adhesion = (groupeId: string, utilisateurId: string) =>
    prisma.membre.findUnique({
      where: { groupeId_utilisateurId: { groupeId, utilisateurId } },
      select: { role: true, partiLe: true },
    });

  it('l’administrateur ajoute un compte par son pseudo, sans tenir compte des majuscules', async () => {
    const admin = await utilisateur();
    const invite = await utilisateur();
    const g = await groupe(admin);

    const res = await ajouter(admin.jeton, g, { pseudo: `  ${invite.pseudo.toUpperCase()} ` });

    expect(res.status).toBe(201);
    expect(res.body as MembreAjoute).toEqual({ utilisateurId: invite.id, pseudo: invite.pseudo });
    expect(await adhesion(g, invite.id)).toEqual({ role: RoleMembre.MEMBRE, partiLe: null });
    // Le membre ajouté est prévenu en direct, pour voir le groupe dans sa liste.
    expect(signaux).toContainEqual([g, invite.id]);
  });

  it('refuse d’ajouter deux fois le même membre', async () => {
    const admin = await utilisateur();
    const invite = await utilisateur();
    const g = await groupe(admin);
    expect((await ajouter(admin.jeton, g, { pseudo: invite.pseudo })).status).toBe(201);

    const res = await ajouter(admin.jeton, g, { pseudo: invite.pseudo });
    expect(res.status).toBe(409);
    expect(code(res)).toBe('DEJA_MEMBRE');
    // L'administrateur lui-même est déjà membre.
    expect(code(await ajouter(admin.jeton, g, { pseudo: admin.pseudo }))).toBe('DEJA_MEMBRE');
  });

  it('fait revenir un ancien membre comme simple membre', async () => {
    const admin = await utilisateur();
    const ancien = await utilisateur();
    const g = await groupe(admin);
    await prisma.membre.create({
      data: {
        groupeId: g,
        utilisateurId: ancien.id,
        role: RoleMembre.ADMIN,
        notificationsCoupees: true,
        ...PASSE,
      },
    });

    const res = await ajouter(admin.jeton, g, { pseudo: ancien.pseudo });
    expect(res.status).toBe(201);
    expect(await adhesion(g, ancien.id)).toEqual({ role: RoleMembre.MEMBRE, partiLe: null });
    // Retour : réglages par défaut, notifications rallumées (T11.0).
    const { notificationsCoupees } = await prisma.membre.findUniqueOrThrow({
      where: { groupeId_utilisateurId: { groupeId: g, utilisateurId: ancien.id } },
    });
    expect(notificationsCoupees).toBe(false);
  });

  it('refuse un pseudo inconnu, un compte sans profil ou supprimé', async () => {
    const admin = await utilisateur();
    const sansProfil = await utilisateur({ profil: false });
    const supprime = await utilisateur({ supprime: true });
    const g = await groupe(admin);

    for (const pseudo of [`${prefixe}-inconnu`, sansProfil.pseudo, supprime.pseudo]) {
      const res = await ajouter(admin.jeton, g, { pseudo });
      expect(res.status).toBe(404);
      expect(code(res)).toBe('UTILISATEUR_INCONNU');
    }
  });

  it('seul l’administrateur ajoute ; un non-membre ou un ancien admin est refusé', async () => {
    const admin = await utilisateur();
    const membre = await utilisateur();
    const etranger = await utilisateur();
    const parti = await utilisateur();
    const invite = await utilisateur();
    const g = await groupe(admin);
    await prisma.membre.createMany({
      data: [
        { groupeId: g, utilisateurId: membre.id },
        { groupeId: g, utilisateurId: parti.id, role: RoleMembre.ADMIN, ...PASSE },
      ],
    });

    expect(code(await ajouter(membre.jeton, g, { pseudo: invite.pseudo }))).toBe('ADMIN_REQUIS');
    expect(code(await ajouter(etranger.jeton, g, { pseudo: invite.pseudo }))).toBe('ACCES_REFUSE');
    expect(code(await ajouter(parti.jeton, g, { pseudo: invite.pseudo }))).toBe('ACCES_REFUSE');
    expect(await adhesion(g, invite.id)).toBeNull();
  });

  it('refuse une requête sans jeton ou une entrée invalide', async () => {
    const admin = await utilisateur();
    const invite = await utilisateur();
    const g = await groupe(admin);

    const sansJeton = await request(app)
      .post(`/api/v1/groupes/${g}/membres`)
      .send({ pseudo: invite.pseudo });
    expect(sansJeton.status).toBe(401);

    for (const corps of [{}, { pseudo: 'a' }, { pseudo: invite.pseudo, role: 'ADMIN' }]) {
      const res = await ajouter(admin.jeton, g, corps);
      expect(res.status).toBe(400);
    }
    expect(code(await ajouter(admin.jeton, 'pas-un-uuid', { pseudo: invite.pseudo }))).toBe(
      'ENTREE_INVALIDE',
    );
    expect(await adhesion(g, invite.id)).toBeNull();
  });

  it('limite les ajouts par compte, quelle que soit l’IP', async () => {
    const admin = await utilisateur();
    const autreAdmin = await utilisateur();
    const g = await groupe(admin);
    const g2 = await groupe(autreAdmin);
    const invites = [await utilisateur(), await utilisateur(), await utilisateur()];

    for (const invite of invites.slice(0, 2)) {
      expect((await ajouter(admin.jeton, g, { pseudo: invite.pseudo }, appLimitee)).status).toBe(
        201,
      );
    }
    const refus = await ajouter(admin.jeton, g, { pseudo: invites[2]?.pseudo ?? '' }, appLimitee);
    expect(refus.status).toBe(429);
    // Un autre compte garde sa propre limite.
    const autre = await ajouter(
      autreAdmin.jeton,
      g2,
      { pseudo: invites[2]?.pseudo ?? '' },
      appLimitee,
    );
    expect(autre.status).toBe(201);
  });

  describe('liste des membres (T02.4)', () => {
    const lister = (jeton: string, groupeId: string) =>
      request(app)
        .get(`/api/v1/groupes/${groupeId}/membres`)
        .set('Authorization', `Bearer ${jeton}`);

    it('montre les membres actifs, l’administrateur en tête, sans les partis ni les supprimés', async () => {
      const admin = await utilisateur();
      const b = await utilisateur();
      const a = await utilisateur();
      const parti = await utilisateur();
      const supprime = await utilisateur();
      const g = await groupe(admin);
      await prisma.membre.createMany({
        data: [
          { groupeId: g, utilisateurId: b.id },
          { groupeId: g, utilisateurId: a.id },
          { groupeId: g, utilisateurId: parti.id, ...PASSE },
          { groupeId: g, utilisateurId: supprime.id },
        ],
      });
      await prisma.utilisateur.update({
        where: { id: supprime.id },
        data: { supprimeLe: new Date() },
      });

      const res = await lister(b.jeton, g);

      expect(res.status).toBe(200);
      // L'administrateur en tête, puis les membres par pseudo (en minuscules).
      const membres = [a, b].sort((x, y) =>
        x.pseudo.toLowerCase().localeCompare(y.pseudo.toLowerCase()),
      );
      expect(res.body as MembreGroupe[]).toEqual([
        { utilisateurId: admin.id, pseudo: admin.pseudo, role: 'ADMIN' },
        ...membres.map((m) => ({ utilisateurId: m.id, pseudo: m.pseudo, role: 'MEMBRE' })),
      ]);
    });

    it('refuse un non-membre, un ancien membre et un identifiant invalide', async () => {
      const admin = await utilisateur();
      const etranger = await utilisateur();
      const ancien = await utilisateur();
      const g = await groupe(admin);
      await prisma.membre.create({ data: { groupeId: g, utilisateurId: ancien.id, ...PASSE } });

      for (const compte of [etranger, ancien]) {
        const res = await lister(compte.jeton, g);
        expect(res.status).toBe(403);
        expect(code(res)).toBe('ACCES_REFUSE');
      }
      expect((await lister(admin.jeton, 'pas-un-uuid')).status).toBe(400);
      expect((await request(app).get(`/api/v1/groupes/${g}/membres`)).status).toBe(401);
    });
  });

  describe('retrait d’un membre (T02.3)', () => {
    const retirer = (jeton: string, groupeId: string, cible: string) =>
      request(app)
        .delete(`/api/v1/groupes/${groupeId}/membres/${cible}`)
        .set('Authorization', `Bearer ${jeton}`);
    const lister = (jeton: string, groupeId: string) =>
      request(app)
        .get(`/api/v1/groupes/${groupeId}/membres`)
        .set('Authorization', `Bearer ${jeton}`);

    it('l’administrateur retire un membre : départ daté, ligne et dépenses gardées, accès coupé', async () => {
      const admin = await utilisateur();
      const membre = await utilisateur();
      const g = await groupe(admin);
      await prisma.membre.create({ data: { groupeId: g, utilisateurId: membre.id } });
      await prisma.depense.create({
        data: {
          groupeId: g,
          titre: 'Courses',
          devise: 'EUR',
          montantCentimes: 1000,
          date: new Date('2027-04-02'),
          payeurId: membre.id,
          participations: {
            create: [
              { utilisateurId: admin.id, partCentimes: 500 },
              { utilisateurId: membre.id, partCentimes: 500 },
            ],
          },
        },
      });
      expect((await lister(membre.jeton, g)).status).toBe(200);

      const res = await retirer(admin.jeton, g, membre.id);

      expect(res.status).toBe(204);
      const apres = await adhesion(g, membre.id);
      expect(apres?.role).toBe(RoleMembre.MEMBRE);
      expect(apres?.partiLe).toBeInstanceOf(Date);
      expect(await prisma.depense.count({ where: { groupeId: g, payeurId: membre.id } })).toBe(1);
      // Il reste dans les soldes, marqué parti.
      const { soldes } = await new ServiceDepenses(prisma).soldes(g);
      expect(soldes.find((x) => x.utilisateurId === membre.id)).toMatchObject({
        soldeCentimes: 500,
        parti: true,
      });
      expect(retraits).toContainEqual([g, membre.id]);
      // L'accès est coupé dès la requête suivante.
      const refus = await lister(membre.jeton, g);
      expect(refus.status).toBe(403);
      expect(code(refus)).toBe('ACCES_REFUSE');
      // Il disparaît de la liste des membres actifs.
      const liste = (await lister(admin.jeton, g)).body as MembreGroupe[];
      expect(liste.map((m) => m.utilisateurId)).toEqual([admin.id]);
    });

    it('refuse un non-administrateur, un non-membre et un ancien membre', async () => {
      const admin = await utilisateur();
      const membre = await utilisateur();
      const autre = await utilisateur();
      const etranger = await utilisateur();
      const ancien = await utilisateur();
      const g = await groupe(admin);
      await prisma.membre.createMany({
        data: [
          { groupeId: g, utilisateurId: membre.id },
          { groupeId: g, utilisateurId: autre.id },
          { groupeId: g, utilisateurId: ancien.id, role: RoleMembre.ADMIN, ...PASSE },
        ],
      });

      expect(code(await retirer(membre.jeton, g, autre.id))).toBe('ADMIN_REQUIS');
      expect(code(await retirer(membre.jeton, g, admin.id))).toBe('ADMIN_REQUIS');
      expect(code(await retirer(etranger.jeton, g, autre.id))).toBe('ACCES_REFUSE');
      expect(code(await retirer(ancien.jeton, g, autre.id))).toBe('ACCES_REFUSE');
      expect(await adhesion(g, autre.id)).toEqual({ role: RoleMembre.MEMBRE, partiLe: null });
      expect(await adhesion(g, admin.id)).toEqual({ role: RoleMembre.ADMIN, partiLe: null });
    });

    it('l’administrateur ne peut pas se retirer lui-même', async () => {
      const admin = await utilisateur();
      const g = await groupe(admin);

      const res = await retirer(admin.jeton, g, admin.id);

      expect(res.status).toBe(409);
      expect(code(res)).toBe('ADMIN_NON_RETIRABLE');
      expect(await adhesion(g, admin.id)).toEqual({ role: RoleMembre.ADMIN, partiLe: null });
    });

    it('refuse un membre inconnu ou déjà parti, d’un autre groupe, et une entrée invalide', async () => {
      const admin = await utilisateur();
      const ancien = await utilisateur();
      const ailleurs = await utilisateur();
      const g = await groupe(admin);
      const g2 = await groupe(ailleurs);
      await prisma.membre.create({ data: { groupeId: g, utilisateurId: ancien.id, ...PASSE } });

      for (const cible of [ancien.id, ailleurs.id, randomUUID()]) {
        const res = await retirer(admin.jeton, g, cible);
        expect(res.status).toBe(404);
        expect(code(res)).toBe('MEMBRE_INCONNU');
      }
      expect(await adhesion(g2, ailleurs.id)).toEqual({ role: RoleMembre.ADMIN, partiLe: null });
      expect(await adhesion(g, ancien.id)).toEqual({
        role: RoleMembre.MEMBRE,
        partiLe: PASSE.partiLe,
      });
      expect(code(await retirer(admin.jeton, g, 'pas-un-uuid'))).toBe('ENTREE_INVALIDE');
      expect((await request(app).delete(`/api/v1/groupes/${g}/membres/${ancien.id}`)).status).toBe(
        401,
      );
    });
  });

  describe('quitter un groupe (T02.6)', () => {
    const quitter = (jeton: string, groupeId: string) =>
      request(app)
        .post(`/api/v1/groupes/${groupeId}/quitter`)
        .set('Authorization', `Bearer ${jeton}`);
    const groupeExiste = async (id: string) => (await prisma.groupe.count({ where: { id } })) === 1;

    it('un membre quitte : départ daté, dépenses gardées, accès coupé', async () => {
      const admin = await utilisateur();
      const membre = await utilisateur();
      const g = await groupe(admin);
      await prisma.membre.create({ data: { groupeId: g, utilisateurId: membre.id } });
      await prisma.depense.create({
        data: {
          groupeId: g,
          titre: 'Taxi',
          devise: 'EUR',
          montantCentimes: 1000,
          date: new Date('2027-04-02'),
          payeurId: membre.id,
          participations: {
            create: [
              { utilisateurId: admin.id, partCentimes: 500 },
              { utilisateurId: membre.id, partCentimes: 500 },
            ],
          },
        },
      });

      const res = await quitter(membre.jeton, g);

      expect(res.status).toBe(204);
      expect((await adhesion(g, membre.id))?.partiLe).toBeInstanceOf(Date);
      const { soldes } = await new ServiceDepenses(prisma).soldes(g);
      expect(soldes.find((x) => x.utilisateurId === membre.id)).toMatchObject({
        soldeCentimes: 500,
        parti: true,
      });
      expect(retraits).toContainEqual([g, membre.id]);
      const refus = await quitter(membre.jeton, g);
      expect(refus.status).toBe(403);
      expect(code(refus)).toBe('ACCES_REFUSE');
      const mesGroupes = await request(app)
        .get('/api/v1/groupes')
        .set('Authorization', `Bearer ${membre.jeton}`);
      expect((mesGroupes.body as { id: string }[]).map((x) => x.id)).not.toContain(g);
      expect(await adhesion(g, admin.id)).toEqual({ role: RoleMembre.ADMIN, partiLe: null });
    });

    it('l’administrateur doit d’abord transférer son rôle s’il reste d’autres membres', async () => {
      const admin = await utilisateur();
      const membre = await utilisateur();
      const g = await groupe(admin);
      await prisma.membre.create({ data: { groupeId: g, utilisateurId: membre.id } });

      const res = await quitter(admin.jeton, g);

      expect(res.status).toBe(409);
      expect(code(res)).toBe('ADMIN_DOIT_TRANSFERER');
      expect(await adhesion(g, admin.id)).toEqual({ role: RoleMembre.ADMIN, partiLe: null });
      expect(await groupeExiste(g)).toBe(true);
    });

    it('le dernier membre, administrateur, supprime le groupe ; les partis et supprimés ne comptent pas', async () => {
      const admin = await utilisateur();
      const ancien = await utilisateur();
      const supprime = await utilisateur({ supprime: true });
      const g = await groupe(admin);
      await prisma.membre.createMany({
        data: [
          { groupeId: g, utilisateurId: ancien.id, ...PASSE },
          { groupeId: g, utilisateurId: supprime.id },
        ],
      });
      await prisma.depense.create({
        data: {
          groupeId: g,
          titre: 'Hôtel',
          devise: 'EUR',
          montantCentimes: 800,
          date: new Date('2027-04-02'),
          payeurId: ancien.id,
          participations: { create: [{ utilisateurId: admin.id, partCentimes: 800 }] },
        },
      });
      const cle = `groupes/${g}/${randomUUID()}.jpg`;
      await prisma.photo.create({
        data: { groupeId: g, auteurId: ancien.id, cle, type: 'image/jpeg', taille: 10 },
      });

      const res = await quitter(admin.jeton, g);

      expect(res.status).toBe(204);
      expect(await groupeExiste(g)).toBe(false);
      expect(await prisma.membre.count({ where: { groupeId: g } })).toBe(0);
      expect(await prisma.depense.count({ where: { groupeId: g } })).toBe(0);
      // Les fichiers de la galerie (T07.1) sont effacés de Garage avec le groupe.
      expect(await prisma.photo.count({ where: { groupeId: g } })).toBe(0);
      expect(photosEffacees).toEqual([[g, cle]]);
      expect(retraits).toContainEqual([g, admin.id]);
    });

    it('refuse un non-membre, un ancien membre, une requête sans jeton et une entrée invalide', async () => {
      const admin = await utilisateur();
      const etranger = await utilisateur();
      const ancien = await utilisateur();
      const g = await groupe(admin);
      await prisma.membre.create({ data: { groupeId: g, utilisateurId: ancien.id, ...PASSE } });

      expect(code(await quitter(etranger.jeton, g))).toBe('ACCES_REFUSE');
      expect(code(await quitter(ancien.jeton, g))).toBe('ACCES_REFUSE');
      expect((await request(app).post(`/api/v1/groupes/${g}/quitter`)).status).toBe(401);
      expect((await quitter(admin.jeton, 'pas-un-uuid')).status).toBe(400);
      expect(await groupeExiste(g)).toBe(true);
      expect(await adhesion(g, ancien.id)).toEqual({
        role: RoleMembre.MEMBRE,
        partiLe: PASSE.partiLe,
      });
    });
  });

  describe('transfert du rôle d’administrateur (T02.7)', () => {
    const transferer = (jeton: string, groupeId: string, corps: object) =>
      request(app)
        .post(`/api/v1/groupes/${groupeId}/admin`)
        .set('Authorization', `Bearer ${jeton}`)
        .send(corps);
    const admins = (groupeId: string) =>
      prisma.membre.findMany({
        where: { groupeId, role: RoleMembre.ADMIN },
        select: { utilisateurId: true },
      });

    it('l’administrateur donne son rôle à un membre actif et redevient simple membre', async () => {
      const admin = await utilisateur();
      const membre = await utilisateur();
      const g = await groupe(admin);
      await prisma.membre.create({ data: { groupeId: g, utilisateurId: membre.id } });

      const res = await transferer(admin.jeton, g, { utilisateurId: membre.id });

      expect(res.status).toBe(204);
      expect(await admins(g)).toEqual([{ utilisateurId: membre.id }]);
      expect(await adhesion(g, admin.id)).toEqual({ role: RoleMembre.MEMBRE, partiLe: null });
      // L'ancien administrateur peut désormais quitter le groupe, le nouveau non.
      expect(code(await transferer(admin.jeton, g, { utilisateurId: membre.id }))).toBe(
        'ADMIN_REQUIS',
      );
      expect(
        (
          await request(app)
            .post(`/api/v1/groupes/${g}/quitter`)
            .set('Authorization', `Bearer ${admin.jeton}`)
        ).status,
      ).toBe(204);
    });

    it('deux transferts simultanés ne laissent qu’un seul administrateur', async () => {
      const admin = await utilisateur();
      const b = await utilisateur();
      const c = await utilisateur();
      const g = await groupe(admin);
      await prisma.membre.createMany({
        data: [
          { groupeId: g, utilisateurId: b.id },
          { groupeId: g, utilisateurId: c.id },
        ],
      });

      const reponses = await Promise.all([
        transferer(admin.jeton, g, { utilisateurId: b.id }),
        transferer(admin.jeton, g, { utilisateurId: c.id }),
      ]);

      expect(reponses.map((r) => r.status).sort()).toEqual([204, 403]);
      const restants = await admins(g);
      expect(restants).toHaveLength(1);
      expect([b.id, c.id]).toContain(restants[0]?.utilisateurId);
    });

    it('refuse un destinataire parti, supprimé, d’un autre groupe ou soi-même, sans rien changer', async () => {
      const admin = await utilisateur();
      const ancien = await utilisateur();
      const supprime = await utilisateur({ supprime: true });
      const ailleurs = await utilisateur();
      const g = await groupe(admin);
      await groupe(ailleurs);
      await prisma.membre.createMany({
        data: [
          { groupeId: g, utilisateurId: ancien.id, ...PASSE },
          { groupeId: g, utilisateurId: supprime.id },
        ],
      });

      for (const cible of [ancien.id, supprime.id, ailleurs.id, randomUUID()]) {
        const res = await transferer(admin.jeton, g, { utilisateurId: cible });
        expect(res.status).toBe(404);
        expect(code(res)).toBe('MEMBRE_INCONNU');
      }
      const soiMeme = await transferer(admin.jeton, g, { utilisateurId: admin.id });
      expect(soiMeme.status).toBe(409);
      expect(code(soiMeme)).toBe('DEJA_ADMIN');
      expect(await admins(g)).toEqual([{ utilisateurId: admin.id }]);
    });

    it('refuse un non-administrateur, un non-membre, une requête sans jeton et une entrée invalide', async () => {
      const admin = await utilisateur();
      const membre = await utilisateur();
      const etranger = await utilisateur();
      const g = await groupe(admin);
      await prisma.membre.create({ data: { groupeId: g, utilisateurId: membre.id } });

      expect(code(await transferer(membre.jeton, g, { utilisateurId: membre.id }))).toBe(
        'ADMIN_REQUIS',
      );
      expect(code(await transferer(etranger.jeton, g, { utilisateurId: etranger.id }))).toBe(
        'ACCES_REFUSE',
      );
      expect(
        (await request(app).post(`/api/v1/groupes/${g}/admin`).send({ utilisateurId: membre.id }))
          .status,
      ).toBe(401);
      for (const corps of [
        {},
        { utilisateurId: 'pas-un-uuid' },
        { utilisateurId: membre.id, role: 'ADMIN' },
      ]) {
        const res = await transferer(admin.jeton, g, corps);
        expect(res.status).toBe(400);
        expect(code(res)).toBe('ENTREE_INVALIDE');
      }
      expect(await admins(g)).toEqual([{ utilisateurId: admin.id }]);
    });
  });
});
