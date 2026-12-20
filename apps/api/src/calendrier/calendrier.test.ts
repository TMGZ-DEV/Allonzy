// Tests de la création, de la liste, de la modification et du retrait des activités du calendrier commun (T08.1, T08.2, T08.3) sur la base de test (voir test/base-de-test.ts).
import { randomUUID } from 'node:crypto';

import { type Activite, type ListeActivites, PSEUDO_ANCIEN_MEMBRE } from '@allonzy/shared';
import type { Express } from 'express';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { creerApplication } from '../application';
import { JetonsAcces } from '../auth/jetons';
import { type PrismaClient, RoleMembre } from '../base';
import type { CorpsErreur } from '../erreurs';
import { creerJournal } from '../journal';
import { preparerBaseDeTest, urlDeTest } from '../test/base-de-test';
import { routesCalendrier } from './routes';
import { ServiceCalendrier } from './service';

const url = urlDeTest();
const SECRET = 'secret-de-test-'.padEnd(48, 'x');
const code = (res: { body: unknown }) => (res.body as CorpsErreur).erreur.code;
const BASE = { titre: 'Musée', date: '2027-04-03', heure: '14:30' };

describe.skipIf(!url)('calendrier commun d’un groupe (allonzy_test)', () => {
  let prisma: PrismaClient;
  let app: Express;
  const jetonsAcces = new JetonsAcces(SECRET);
  const prefixe = `cal-${randomUUID().slice(0, 8)}`;
  const groupeIds: string[] = [];
  let compteur = 0;

  beforeAll(() => {
    prisma = preparerBaseDeTest(url);
    app = creerApplication(creerJournal({ LOG_LEVEL: 'silent' }), (api) => {
      api.use(routesCalendrier(new ServiceCalendrier(prisma), prisma, jetonsAcces, 1000));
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

  const creer = (jeton: string, groupeId: string, corps: object) =>
    request(app)
      .post(`/api/v1/groupes/${groupeId}/activites`)
      .set('Authorization', `Bearer ${jeton}`)
      .send(corps);

  const lister = (jeton: string, groupeId: string) =>
    request(app)
      .get(`/api/v1/groupes/${groupeId}/activites`)
      .set('Authorization', `Bearer ${jeton}`);

  const retirer = (jeton: string, groupeId: string, activiteId: string) =>
    request(app)
      .delete(`/api/v1/groupes/${groupeId}/activites/${activiteId}`)
      .set('Authorization', `Bearer ${jeton}`);

  const modifier = (jeton: string, groupeId: string, activiteId: string, corps: object) =>
    request(app)
      .put(`/api/v1/groupes/${groupeId}/activites/${activiteId}`)
      .set('Authorization', `Bearer ${jeton}`)
      .send(corps);

  /** Crée une activité par l'API et renvoie son identifiant. */
  async function activite(auteur: Compte, groupeId: string): Promise<string> {
    return ((await creer(auteur.jeton, groupeId, BASE).expect(201)).body as Activite).id;
  }

  it('crée une activité avec titre, jour, heure, lieu et description, signée par son auteur', async () => {
    const a = await utilisateur();
    const g = await groupe([a]);
    const res = await creer(a.jeton, g, {
      ...BASE,
      titre: ' Musée Ghibli ',
      lieu: 'Mitaka',
      description: 'Billets achetés',
    });
    expect(res.status).toBe(201);
    const activite = res.body as Activite;
    expect(activite).toMatchObject({
      titre: 'Musée Ghibli',
      date: '2027-04-03',
      heure: '14:30',
      lieu: 'Mitaka',
      description: 'Billets achetés',
      auteur: { utilisateurId: a.id, pseudo: a.pseudo },
      peutSupprimer: true,
      peutModifier: true,
    });
    expect(Number.isNaN(Date.parse(activite.creeLe))).toBe(false);
  });

  it('accepte une activité sans lieu ni description', async () => {
    const a = await utilisateur();
    const g = await groupe([a]);
    const res = await creer(a.jeton, g, { ...BASE, lieu: '', description: null });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ lieu: null, description: null });
  });

  it('montre les activités à tous les membres, à la bonne date, dans l’ordre chronologique', async () => {
    const [a, b] = [await utilisateur(), await utilisateur()];
    const g = await groupe([a, b]);
    for (const [compte, corps] of [
      [a, { titre: 'Dîner', date: '2027-04-03', heure: '20:00' }],
      [b, { titre: 'Arrivée', date: '2027-04-01', heure: '09:15' }],
      [a, { titre: 'Petit-déjeuner', date: '2027-04-03', heure: '08:00' }],
      [b, { titre: 'Veille', date: '2027-03-31', heure: '23:59' }],
    ] as const) {
      expect((await creer(compte.jeton, g, corps)).status).toBe(201);
    }
    for (const lecteur of [a, b]) {
      const res = await lister(lecteur.jeton, g);
      expect(res.status).toBe(200);
      const { activites } = res.body as ListeActivites;
      expect(activites.map((x) => [x.date, x.heure, x.titre, x.auteur.pseudo])).toEqual([
        ['2027-03-31', '23:59', 'Veille', b.pseudo],
        ['2027-04-01', '09:15', 'Arrivée', b.pseudo],
        ['2027-04-03', '08:00', 'Petit-déjeuner', a.pseudo],
        ['2027-04-03', '20:00', 'Dîner', a.pseudo],
      ]);
    }
  });

  it('n’affiche pas les activités d’un autre groupe', async () => {
    const a = await utilisateur();
    const [g1, g2] = [await groupe([a]), await groupe([a])];
    await creer(a.jeton, g1, BASE);
    const { activites } = (await lister(a.jeton, g2)).body as ListeActivites;
    expect(activites).toEqual([]);
  });

  it('montre « Ancien membre » pour l’auteur dont le compte est supprimé', async () => {
    const [a, b] = [await utilisateur(), await utilisateur()];
    const g = await groupe([a, b]);
    await creer(b.jeton, g, BASE);
    await prisma.utilisateur.update({
      where: { id: b.id },
      data: { pseudo: PSEUDO_ANCIEN_MEMBRE, supprimeLe: new Date() },
    });
    const { activites } = (await lister(a.jeton, g)).body as ListeActivites;
    expect(activites[0]?.auteur.pseudo).toBe(PSEUDO_ANCIEN_MEMBRE);
  });

  it('refuse les entrées invalides (titre, jour ou heure absents ou mal formés, champs en trop)', async () => {
    const a = await utilisateur();
    const g = await groupe([a]);
    for (const corps of [
      {},
      { date: BASE.date, heure: BASE.heure },
      { titre: 'Bar', heure: BASE.heure },
      { titre: 'Bar', date: BASE.date },
      { ...BASE, titre: '   ' },
      { ...BASE, titre: 'a'.repeat(81) },
      { ...BASE, date: '03/04/2027' },
      { ...BASE, date: '2027-02-30' },
      { ...BASE, date: '0000-01-01' },
      { ...BASE, heure: '24:00' },
      { ...BASE, heure: '9h' },
      { ...BASE, lieu: 'a'.repeat(121) },
      { ...BASE, titre: 'Bar\u0000' },
      { ...BASE, auteurId: a.id },
      { ...BASE, groupeId: g },
    ]) {
      expect(code(await creer(a.jeton, g, corps))).toBe('ENTREE_INVALIDE');
    }
    expect(await prisma.activiteCalendrier.count({ where: { groupeId: g } })).toBe(0);
  });

  it('réserve la création et la liste aux membres actifs du groupe', async () => {
    const [a, etranger, parti] = [await utilisateur(), await utilisateur(), await utilisateur()];
    const g = await groupe([a], [parti]);
    for (const intrus of [etranger, parti]) {
      expect(code(await creer(intrus.jeton, g, BASE))).toBe('ACCES_REFUSE');
      expect(code(await lister(intrus.jeton, g))).toBe('ACCES_REFUSE');
    }
    const sansJeton = await request(app).post(`/api/v1/groupes/${g}/activites`).send(BASE);
    expect(sansJeton.status).toBe(401);
    expect((await request(app).get(`/api/v1/groupes/${g}/activites`)).status).toBe(401);
    expect(code(await lister(a.jeton, 'pas-un-uuid'))).toBe('ENTREE_INVALIDE');
    expect(await prisma.activiteCalendrier.count({ where: { groupeId: g } })).toBe(0);
  });

  it('limite le nombre de créations par IP', async () => {
    const limitee = creerApplication(creerJournal({ LOG_LEVEL: 'silent' }), (api) => {
      api.use(routesCalendrier(new ServiceCalendrier(prisma), prisma, jetonsAcces, 1));
    });
    const a = await utilisateur();
    const g = await groupe([a]);
    const envoi = () =>
      request(limitee)
        .post(`/api/v1/groupes/${g}/activites`)
        .set('Authorization', `Bearer ${a.jeton}`)
        .send(BASE);
    expect((await envoi()).status).toBe(201);
    expect(code(await envoi().expect(429))).toBe('TROP_DE_TENTATIVES');
  });

  it('garde en base les contraintes du titre et de l’heure', async () => {
    const a = await utilisateur();
    const g = await groupe([a]);
    const ligne = { groupeId: g, auteurId: a.id, date: new Date('2027-04-03') };
    await expect(
      prisma.activiteCalendrier.create({ data: { ...ligne, titre: '  ', heure: '10:00' } }),
    ).rejects.toThrow();
    await expect(
      prisma.activiteCalendrier.create({ data: { ...ligne, titre: 'Bar', heure: '25:00' } }),
    ).rejects.toThrow();
  });

  it('retire une activité de son auteur : elle disparaît du calendrier de tous les membres', async () => {
    const [admin, auteur] = [await utilisateur(), await utilisateur()];
    const g = await groupe([admin, auteur]);
    const id = await activite(auteur, g);
    const garde = await activite(admin, g);
    expect((await retirer(auteur.jeton, g, id)).status).toBe(204);
    for (const membre of [admin, auteur]) {
      const { activites } = (await lister(membre.jeton, g)).body as ListeActivites;
      expect(activites.map((x) => x.id)).toEqual([garde]);
    }
    expect(code(await retirer(auteur.jeton, g, id))).toBe('ACTIVITE_INTROUVABLE');
  });

  it('laisse l’administrateur retirer l’activité d’un autre membre', async () => {
    const [admin, auteur] = [await utilisateur(), await utilisateur()];
    const g = await groupe([admin, auteur]);
    const id = await activite(auteur, g);
    expect((await retirer(admin.jeton, g, id)).status).toBe(204);
    expect(await prisma.activiteCalendrier.count({ where: { id } })).toBe(0);
  });

  it('dit à chaque membre s’il peut retirer une activité', async () => {
    const [admin, auteur, autre] = [await utilisateur(), await utilisateur(), await utilisateur()];
    const g = await groupe([admin, auteur, autre]);
    await activite(auteur, g);
    const peut = async (m: Compte) =>
      ((await lister(m.jeton, g)).body as ListeActivites).activites[0]?.peutSupprimer;
    expect(await peut(admin)).toBe(true);
    expect(await peut(auteur)).toBe(true);
    expect(await peut(autre)).toBe(false);
  });

  it('refuse le retrait à un autre membre, à un non-membre et hors du groupe', async () => {
    const [admin, auteur, autre, etranger, parti] = [
      await utilisateur(),
      await utilisateur(),
      await utilisateur(),
      await utilisateur(),
      await utilisateur(),
    ];
    const g = await groupe([admin, auteur, autre], [parti]);
    const autreGroupe = await groupe([etranger]);
    const id = await activite(auteur, g);
    expect(code(await retirer(autre.jeton, g, id))).toBe('ACTIVITE_NON_SUPPRIMABLE');
    expect(code(await retirer(etranger.jeton, g, id))).toBe('ACCES_REFUSE');
    expect(code(await retirer(parti.jeton, g, id))).toBe('ACCES_REFUSE');
    // Activité d'un autre groupe passée par le groupe de l'intrus : introuvable.
    expect(code(await retirer(etranger.jeton, autreGroupe, id))).toBe('ACTIVITE_INTROUVABLE');
    expect((await request(app).delete(`/api/v1/groupes/${g}/activites/${id}`)).status).toBe(401);
    expect(code(await retirer(auteur.jeton, g, 'pas-un-uuid'))).toBe('ENTREE_INVALIDE');
    expect(await prisma.activiteCalendrier.count({ where: { id } })).toBe(1);
  });

  it('limite le nombre de retraits par IP', async () => {
    const limitee = creerApplication(creerJournal({ LOG_LEVEL: 'silent' }), (api) => {
      api.use(routesCalendrier(new ServiceCalendrier(prisma), prisma, jetonsAcces, 1));
    });
    const a = await utilisateur();
    const g = await groupe([a]);
    const [id1, id2] = [await activite(a, g), await activite(a, g)];
    const envoi = (id: string) =>
      request(limitee)
        .delete(`/api/v1/groupes/${g}/activites/${id}`)
        .set('Authorization', `Bearer ${a.jeton}`);
    expect((await envoi(id1)).status).toBe(204);
    expect(code(await envoi(id2).expect(429))).toBe('TROP_DE_TENTATIVES');
  });

  it('modifie titre, jour, heure et lieu d’une activité : tous les membres voient le changement', async () => {
    const [admin, auteur] = [await utilisateur(), await utilisateur()];
    const g = await groupe([admin, auteur]);
    const creee = (
      await creer(auteur.jeton, g, { ...BASE, lieu: 'Ueno', description: 'Billets' }).expect(201)
    ).body as Activite;
    const res = await modifier(auteur.jeton, g, creee.id, {
      titre: ' Musée national ',
      date: '2027-04-05',
      heure: '09:15',
      lieu: 'Tokyo',
      description: '',
    });
    expect(res.status).toBe(200);
    const attendue = {
      id: creee.id,
      titre: 'Musée national',
      date: '2027-04-05',
      heure: '09:15',
      lieu: 'Tokyo',
      description: null,
      auteur: { utilisateurId: auteur.id, pseudo: auteur.pseudo },
      creeLe: creee.creeLe,
    };
    expect(res.body).toMatchObject({ ...attendue, peutModifier: true });
    for (const membre of [admin, auteur]) {
      const { activites } = (await lister(membre.jeton, g)).body as ListeActivites;
      expect(activites).toEqual([expect.objectContaining(attendue)]);
    }
  });

  it('applique à la modification les règles de la création', async () => {
    const a = await utilisateur();
    const g = await groupe([a]);
    const id = await activite(a, g);
    for (const corps of [
      { ...BASE, titre: '   ' },
      { ...BASE, date: '2027-02-30' },
      { ...BASE, date: '1999-12-31' },
      { ...BASE, heure: '24:00' },
      { ...BASE, lieu: 'x'.repeat(121) },
      { titre: 'Musée', date: '2027-04-03' },
      { ...BASE, auteurId: a.id },
      { ...BASE, groupeId: g },
    ]) {
      expect(code(await modifier(a.jeton, g, id, corps).expect(400))).toBe('ENTREE_INVALIDE');
    }
    expect(((await lister(a.jeton, g)).body as ListeActivites).activites[0]).toMatchObject(BASE);
  });

  it('laisse l’administrateur modifier l’activité d’un autre membre, sans en changer l’auteur', async () => {
    const [admin, auteur] = [await utilisateur(), await utilisateur()];
    const g = await groupe([admin, auteur]);
    const id = await activite(auteur, g);
    const res = await modifier(admin.jeton, g, id, { ...BASE, titre: 'Onsen' });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ titre: 'Onsen', auteur: { utilisateurId: auteur.id } });
  });

  it('dit à chaque membre s’il peut modifier une activité', async () => {
    const [admin, auteur, autre] = [await utilisateur(), await utilisateur(), await utilisateur()];
    const g = await groupe([admin, auteur, autre]);
    await activite(auteur, g);
    const peut = async (m: Compte) =>
      ((await lister(m.jeton, g)).body as ListeActivites).activites[0]?.peutModifier;
    expect(await peut(admin)).toBe(true);
    expect(await peut(auteur)).toBe(true);
    expect(await peut(autre)).toBe(false);
  });

  it('refuse la modification à un autre membre, à un non-membre et hors du groupe', async () => {
    const [admin, auteur, autre, etranger, parti] = [
      await utilisateur(),
      await utilisateur(),
      await utilisateur(),
      await utilisateur(),
      await utilisateur(),
    ];
    const g = await groupe([admin, auteur, autre], [parti]);
    const autreGroupe = await groupe([etranger]);
    const id = await activite(auteur, g);
    const corps = { ...BASE, titre: 'Piraté' };
    expect(code(await modifier(autre.jeton, g, id, corps))).toBe('ACTIVITE_NON_MODIFIABLE');
    expect(code(await modifier(etranger.jeton, g, id, corps))).toBe('ACCES_REFUSE');
    expect(code(await modifier(parti.jeton, g, id, corps))).toBe('ACCES_REFUSE');
    expect(code(await modifier(etranger.jeton, autreGroupe, id, corps))).toBe(
      'ACTIVITE_INTROUVABLE',
    );
    expect(
      (await request(app).put(`/api/v1/groupes/${g}/activites/${id}`).send(corps)).status,
    ).toBe(401);
    expect(code(await modifier(auteur.jeton, g, 'pas-un-uuid', corps))).toBe('ENTREE_INVALIDE');
    expect(code(await modifier(auteur.jeton, g, randomUUID(), corps))).toBe(
      'ACTIVITE_INTROUVABLE',
    );
    const enBase = await prisma.activiteCalendrier.findUnique({ where: { id } });
    expect(enBase?.titre).toBe(BASE.titre);
  });

  it('limite le nombre de modifications par IP', async () => {
    const limitee = creerApplication(creerJournal({ LOG_LEVEL: 'silent' }), (api) => {
      api.use(routesCalendrier(new ServiceCalendrier(prisma), prisma, jetonsAcces, 1));
    });
    const a = await utilisateur();
    const g = await groupe([a]);
    const id = await activite(a, g);
    const envoi = () =>
      request(limitee)
        .put(`/api/v1/groupes/${g}/activites/${id}`)
        .set('Authorization', `Bearer ${a.jeton}`)
        .send(BASE);
    expect((await envoi()).status).toBe(200);
    expect(code(await envoi().expect(429))).toBe('TROP_DE_TENTATIVES');
  });
});
