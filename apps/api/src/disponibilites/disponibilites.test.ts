// Tests de l'ajout, de la liste et du retrait des disponibilités des membres (T09.1, T09.2) sur la base de test (voir test/base-de-test.ts).
import { randomUUID } from 'node:crypto';

import {
  type Disponibilite,
  DISPONIBILITES_MAX_PAR_MEMBRE,
  type ListeCreneaux,
  type ListeDisponibilites,
} from '@allonzy/shared';
import type { Express } from 'express';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { creerApplication } from '../application';
import { JetonsAcces } from '../auth/jetons';
import { type PrismaClient, RoleMembre } from '../base';
import type { CorpsErreur } from '../erreurs';
import { creerJournal } from '../journal';
import { preparerBaseDeTest, urlDeTest } from '../test/base-de-test';
import { routesDisponibilites } from './routes';
import { ServiceDisponibilites } from './service';

const url = urlDeTest();
const SECRET = 'secret-de-test-'.padEnd(48, 'x');
const code = (res: { body: unknown }) => (res.body as CorpsErreur).erreur.code;
// Horloge fixe : les créneaux antérieurs à ce jour sont ignorés.
const AUJOURDHUI = new Date('2027-01-15T10:00:00Z');
const PLAGE = { debut: '2027-04-03', fin: '2027-04-06' };

describe.skipIf(!url)('disponibilités des membres d’un groupe (allonzy_test)', () => {
  let prisma: PrismaClient;
  let app: Express;
  const jetonsAcces = new JetonsAcces(SECRET);
  const prefixe = `dispo-${randomUUID().slice(0, 8)}`;
  const groupeIds: string[] = [];
  let compteur = 0;

  beforeAll(() => {
    prisma = preparerBaseDeTest(url);
    app = creerApplication(creerJournal({ LOG_LEVEL: 'silent' }), (api) => {
      api.use(
        routesDisponibilites(
          new ServiceDisponibilites(prisma, () => AUJOURDHUI),
          prisma,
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

  interface Compte {
    id: string;
    pseudo: string;
    jeton: string;
  }

  async function utilisateur(): Promise<Compte> {
    compteur += 1;
    const pseudo = `${prefixe}-U${String(compteur)}`;
    const u = await prisma.utilisateur.create({
      data: { pseudo, pseudoCle: pseudo.toLowerCase(), profilCreeLe: new Date() },
      select: { id: true },
    });
    return { id: u.id, pseudo, jeton: await jetonsAcces.signer(u.id) };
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

  const ajouter = (jeton: string, groupeId: string, corps: object) =>
    request(app)
      .post(`/api/v1/groupes/${groupeId}/disponibilites`)
      .set('Authorization', `Bearer ${jeton}`)
      .send(corps);

  const lister = (jeton: string, groupeId: string) =>
    request(app)
      .get(`/api/v1/groupes/${groupeId}/disponibilites`)
      .set('Authorization', `Bearer ${jeton}`);

  const retirer = (jeton: string, groupeId: string, disponibiliteId: string) =>
    request(app)
      .delete(`/api/v1/groupes/${groupeId}/disponibilites/${disponibiliteId}`)
      .set('Authorization', `Bearer ${jeton}`);

  const creneaux = (jeton: string, groupeId: string, requete = '') =>
    request(app)
      .get(`/api/v1/groupes/${groupeId}/disponibilites/creneaux${requete}`)
      .set('Authorization', `Bearer ${jeton}`);

  const idDe = (res: { body: unknown }) => (res.body as Disponibilite).id;

  it('ajoute une plage de jours au nom du membre connecté', async () => {
    const a = await utilisateur();
    const g = await groupe([a]);
    const res = await ajouter(a.jeton, g, PLAGE);
    expect(res.status).toBe(201);
    const dispo = res.body as Disponibilite;
    expect(dispo).toMatchObject({ ...PLAGE, membre: { utilisateurId: a.id, pseudo: a.pseudo } });
    expect(Number.isNaN(Date.parse(dispo.creeLe))).toBe(false);
  });

  it('ajoute un seul jour (début = fin)', async () => {
    const a = await utilisateur();
    const g = await groupe([a]);
    const res = await ajouter(a.jeton, g, { debut: '2027-04-03', fin: '2027-04-03' });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ debut: '2027-04-03', fin: '2027-04-03' });
  });

  it('refuse une date de fin antérieure à la date de début', async () => {
    const a = await utilisateur();
    const g = await groupe([a]);
    const res = await ajouter(a.jeton, g, { debut: '2027-04-06', fin: '2027-04-03' });
    expect(res.status).toBe(400);
    expect(code(res)).toBe('ENTREE_INVALIDE');
    expect(await prisma.disponibilite.count({ where: { groupeId: g } })).toBe(0);
  });

  it('montre les disponibilités à tous les membres, dans l’ordre chronologique', async () => {
    const [a, b] = [await utilisateur(), await utilisateur()];
    const g = await groupe([a, b]);
    for (const [compte, corps] of [
      [a, { debut: '2027-04-05', fin: '2027-04-08' }],
      [b, { debut: '2027-04-01', fin: '2027-04-03' }],
      [b, { debut: '2027-04-05', fin: '2027-04-05' }],
    ] as const) {
      expect((await ajouter(compte.jeton, g, corps)).status).toBe(201);
    }
    for (const lecteur of [a, b]) {
      const res = await lister(lecteur.jeton, g);
      expect(res.status).toBe(200);
      const { disponibilites } = res.body as ListeDisponibilites;
      expect(disponibilites.map((d) => [d.debut, d.fin, d.membre.pseudo])).toEqual([
        ['2027-04-01', '2027-04-03', b.pseudo],
        ['2027-04-05', '2027-04-05', b.pseudo],
        ['2027-04-05', '2027-04-08', a.pseudo],
      ]);
    }
  });

  it('n’affiche ni celles d’un autre groupe ni celles d’un membre parti', async () => {
    const [a, b] = [await utilisateur(), await utilisateur()];
    const [g1, g2] = [await groupe([a, b]), await groupe([a])];
    await ajouter(a.jeton, g1, PLAGE);
    await ajouter(b.jeton, g1, PLAGE);
    expect(((await lister(a.jeton, g2)).body as ListeDisponibilites).disponibilites).toEqual([]);
    await prisma.membre.updateMany({
      where: { groupeId: g1, utilisateurId: b.id },
      data: { partiLe: new Date() },
    });
    const { disponibilites } = (await lister(a.jeton, g1)).body as ListeDisponibilites;
    expect(disponibilites.map((d) => d.membre.utilisateurId)).toEqual([a.id]);
  });

  it('refuse les entrées invalides (jours absents, mal formés, avec heure, champs en trop)', async () => {
    const a = await utilisateur();
    const g = await groupe([a]);
    for (const corps of [
      {},
      { debut: PLAGE.debut },
      { fin: PLAGE.fin },
      { ...PLAGE, debut: '03/04/2027' },
      { ...PLAGE, debut: '2027-02-30' },
      { ...PLAGE, debut: '0000-01-01' },
      { ...PLAGE, fin: '2101-01-01' },
      { ...PLAGE, fin: '2027-04-06T10:00:00Z' },
      { ...PLAGE, utilisateurId: randomUUID() },
      { ...PLAGE, groupeId: g },
    ]) {
      expect(code(await ajouter(a.jeton, g, corps))).toBe('ENTREE_INVALIDE');
    }
    expect(await prisma.disponibilite.count({ where: { groupeId: g } })).toBe(0);
  });

  it('réserve l’ajout et la liste aux membres actifs du groupe', async () => {
    const [a, etranger, parti] = [await utilisateur(), await utilisateur(), await utilisateur()];
    const g = await groupe([a], [parti]);
    for (const intrus of [etranger, parti]) {
      expect(code(await ajouter(intrus.jeton, g, PLAGE))).toBe('ACCES_REFUSE');
      expect(code(await lister(intrus.jeton, g))).toBe('ACCES_REFUSE');
    }
    const sansJeton = await request(app).post(`/api/v1/groupes/${g}/disponibilites`).send(PLAGE);
    expect(sansJeton.status).toBe(401);
    expect((await request(app).get(`/api/v1/groupes/${g}/disponibilites`)).status).toBe(401);
    expect(code(await lister(a.jeton, 'pas-un-uuid'))).toBe('ENTREE_INVALIDE');
    expect(await prisma.disponibilite.count({ where: { groupeId: g } })).toBe(0);
  });

  it('borne le nombre de disponibilités d’un membre dans un groupe', async () => {
    const a = await utilisateur();
    const g = await groupe([a]);
    const jour = new Date('2027-04-03');
    await prisma.disponibilite.createMany({
      data: Array.from({ length: DISPONIBILITES_MAX_PAR_MEMBRE }, () => ({
        groupeId: g,
        utilisateurId: a.id,
        debut: jour,
        fin: jour,
      })),
    });
    const res = await ajouter(a.jeton, g, PLAGE);
    expect(res.status).toBe(409);
    expect(code(res)).toBe('DISPONIBILITES_TROP_NOMBREUSES');
  });

  it('limite le nombre d’ajouts par IP', async () => {
    const limitee = creerApplication(creerJournal({ LOG_LEVEL: 'silent' }), (api) => {
      api.use(
        routesDisponibilites(
          new ServiceDisponibilites(prisma, () => AUJOURDHUI),
          prisma,
          jetonsAcces,
          1,
        ),
      );
    });
    const a = await utilisateur();
    const g = await groupe([a]);
    const envoi = () =>
      request(limitee)
        .post(`/api/v1/groupes/${g}/disponibilites`)
        .set('Authorization', `Bearer ${a.jeton}`)
        .send(PLAGE);
    expect((await envoi()).status).toBe(201);
    expect(code(await envoi().expect(429))).toBe('TROP_DE_TENTATIVES');
  });

  it('garde en base la contrainte fin ≥ début', async () => {
    const a = await utilisateur();
    const g = await groupe([a]);
    await expect(
      prisma.disponibilite.create({
        data: {
          groupeId: g,
          utilisateurId: a.id,
          debut: new Date('2027-04-06'),
          fin: new Date('2027-04-03'),
        },
      }),
    ).rejects.toThrow();
  });

  it('retire une disponibilité de son auteur, pour tous les membres', async () => {
    const [a, b] = [await utilisateur(), await utilisateur()];
    const g = await groupe([a, b]);
    const gardee = idDe(await ajouter(a.jeton, g, PLAGE));
    const retiree = idDe(await ajouter(a.jeton, g, { debut: '2027-04-08', fin: '2027-04-08' }));
    const res = await retirer(a.jeton, g, retiree);
    expect(res.status).toBe(204);
    const vue = (await lister(b.jeton, g)).body as ListeDisponibilites;
    expect(vue.disponibilites.map((d) => d.id)).toEqual([gardee]);
    expect(code(await retirer(a.jeton, g, retiree))).toBe('DISPONIBILITE_INTROUVABLE');
  });

  it('refuse le retrait de la disponibilité d’un autre membre, même par l’administrateur', async () => {
    const [admin, b] = [await utilisateur(), await utilisateur()];
    const g = await groupe([admin, b]);
    const dispoB = idDe(await ajouter(b.jeton, g, PLAGE));
    const res = await retirer(admin.jeton, g, dispoB);
    expect(res.status).toBe(403);
    expect(code(res)).toBe('DISPONIBILITE_NON_SUPPRIMABLE');
    expect(await prisma.disponibilite.count({ where: { id: dispoB } })).toBe(1);
  });

  it('réserve le retrait aux membres actifs et ne vise que le groupe de la route', async () => {
    const [a, parti] = [await utilisateur(), await utilisateur()];
    const g = await groupe([a], [parti]);
    const autre = await groupe([a]);
    const dispo = idDe(await ajouter(a.jeton, g, PLAGE));
    // Disponibilité du membre parti, ajoutée avant son départ.
    const avantDepart = await prisma.disponibilite.create({
      data: {
        groupeId: g,
        utilisateurId: parti.id,
        debut: new Date(PLAGE.debut),
        fin: new Date(PLAGE.fin),
      },
      select: { id: true },
    });
    expect(code(await retirer(parti.jeton, g, avantDepart.id))).toBe('ACCES_REFUSE');
    expect(code(await retirer(a.jeton, autre, dispo))).toBe('DISPONIBILITE_INTROUVABLE');
    expect(code(await retirer(a.jeton, g, 'pas-un-uuid'))).toBe('ENTREE_INVALIDE');
    const sansJeton = await request(app).delete(`/api/v1/groupes/${g}/disponibilites/${dispo}`);
    expect(sansJeton.status).toBe(401);
    expect(await prisma.disponibilite.count({ where: { groupeId: g } })).toBe(2);
  });

  it('classe les créneaux à venir par membres disponibles puis par durée, avec leurs noms', async () => {
    const [a, b, c] = [await utilisateur(), await utilisateur(), await utilisateur()];
    const g = await groupe([a, b, c]);
    await ajouter(a.jeton, g, { debut: '2027-07-01', fin: '2027-07-10' });
    await ajouter(b.jeton, g, { debut: '2027-07-04', fin: '2027-07-08' });
    await ajouter(c.jeton, g, { debut: '2027-07-06', fin: '2027-07-06' });
    // Passée : ignorée.
    await ajouter(c.jeton, g, { debut: '2026-12-01', fin: '2026-12-20' });

    const res = await creneaux(c.jeton, g);
    expect(res.status).toBe(200);
    const liste = res.body as ListeCreneaux;
    expect(liste.dureeMin).toBe(2);
    expect(liste.creneaux).toEqual([
      {
        debut: '2027-07-04',
        fin: '2027-07-08',
        duree: 5,
        membres: [a, b]
          .map((m) => ({ utilisateurId: m.id, pseudo: m.pseudo }))
          .sort((x, y) => x.pseudo.localeCompare(y.pseudo, 'fr')),
      },
      {
        debut: '2027-07-01',
        fin: '2027-07-10',
        duree: 10,
        membres: [{ utilisateurId: a.id, pseudo: a.pseudo }],
      },
    ]);

    const unJour = (await creneaux(a.jeton, g, '?dureeMin=1')).body as ListeCreneaux;
    expect(unJour.dureeMin).toBe(1);
    expect(unJour.creneaux[0]).toMatchObject({ debut: '2027-07-06', fin: '2027-07-06', duree: 1 });
    expect(unJour.creneaux[0]?.membres).toHaveLength(3);
  });

  it('met à jour le classement après un ajout ou un retrait, sans les membres partis', async () => {
    const [a, b, parti] = [await utilisateur(), await utilisateur(), await utilisateur()];
    const g = await groupe([a, b], [parti]);
    await prisma.disponibilite.create({
      data: {
        groupeId: g,
        utilisateurId: parti.id,
        debut: new Date('2027-05-01'),
        fin: new Date('2027-05-31'),
      },
    });
    await ajouter(a.jeton, g, { debut: '2027-05-01', fin: '2027-05-05' });
    const ajout = await ajouter(b.jeton, g, { debut: '2027-05-02', fin: '2027-05-04' });
    const membres = async () =>
      ((await creneaux(a.jeton, g)).body as ListeCreneaux).creneaux.map((c) => c.membres.length);
    expect(await membres()).toEqual([2, 1]);

    await retirer(b.jeton, g, idDe(ajout));
    expect(await membres()).toEqual([1]);
  });

  it('refuse une durée minimale invalide ou un paramètre inconnu', async () => {
    const a = await utilisateur();
    const g = await groupe([a]);
    for (const requete of ['?dureeMin=0', '?dureeMin=61', '?dureeMin=deux', '?autre=1']) {
      const res = await creneaux(a.jeton, g, requete);
      expect(res.status).toBe(400);
      expect(code(res)).toBe('ENTREE_INVALIDE');
    }
  });

  it('réserve les créneaux aux membres actifs du groupe', async () => {
    const [a, intrus, parti] = [await utilisateur(), await utilisateur(), await utilisateur()];
    const g = await groupe([a], [parti]);
    expect((await creneaux(intrus.jeton, g)).status).toBe(403);
    expect((await creneaux(parti.jeton, g)).status).toBe(403);
    expect((await request(app).get(`/api/v1/groupes/${g}/disponibilites/creneaux`)).status).toBe(
      401,
    );
  });
});
