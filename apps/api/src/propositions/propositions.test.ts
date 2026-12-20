// Tests de la création, de la liste (T05.1) et de la suppression (T05.2) des propositions d'activité sur la base de test (voir test/base-de-test.ts).
import { randomUUID } from 'node:crypto';

import { type ListePropositions, type Proposition, PSEUDO_ANCIEN_MEMBRE } from '@allonzy/shared';
import type { Express } from 'express';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { creerApplication } from '../application';
import { JetonsAcces } from '../auth/jetons';
import { type PrismaClient, RoleMembre } from '../base';
import type { CorpsErreur } from '../erreurs';
import { creerJournal } from '../journal';
import { preparerBaseDeTest, urlDeTest } from '../test/base-de-test';
import { routesPropositions } from './routes';
import { ServicePropositions } from './service';

const url = urlDeTest();
const SECRET = 'secret-de-test-'.padEnd(48, 'x');
const code = (res: { body: unknown }) => (res.body as CorpsErreur).erreur.code;

describe.skipIf(!url)('propositions d’activité d’un groupe (allonzy_test)', () => {
  let prisma: PrismaClient;
  let app: Express;
  const jetonsAcces = new JetonsAcces(SECRET);
  const prefixe = `prop-${randomUUID().slice(0, 8)}`;
  const groupeIds: string[] = [];
  let compteur = 0;

  beforeAll(() => {
    prisma = preparerBaseDeTest(url);
    app = creerApplication(creerJournal({ LOG_LEVEL: 'silent' }), (api) => {
      api.use(routesPropositions(new ServicePropositions(prisma), prisma, jetonsAcces, 1000));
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
      .post(`/api/v1/groupes/${groupeId}/propositions`)
      .set('Authorization', `Bearer ${jeton}`)
      .send(corps);

  const lister = (jeton: string, groupeId: string) =>
    request(app)
      .get(`/api/v1/groupes/${groupeId}/propositions`)
      .set('Authorization', `Bearer ${jeton}`);

  const supprimer = (jeton: string, groupeId: string, propositionId: string) =>
    request(app)
      .delete(`/api/v1/groupes/${groupeId}/propositions/${propositionId}`)
      .set('Authorization', `Bearer ${jeton}`);

  /** Crée une proposition et renvoie son identifiant. */
  async function proposer(compte: Compte, groupeId: string, titre = 'Plage'): Promise<string> {
    const res = await creer(compte.jeton, groupeId, { titre });
    expect(res.status).toBe(201);
    return (res.body as Proposition).id;
  }

  it('crée une proposition avec titre, description et lieu, signée par son auteur', async () => {
    const a = await utilisateur();
    const g = await groupe([a]);
    const res = await creer(a.jeton, g, {
      titre: ' Randonnée au mont Fuji ',
      description: 'Départ à 5 h',
      lieu: 'Kawaguchiko',
    });
    expect(res.status).toBe(201);
    const p = res.body as Proposition;
    expect(p).toMatchObject({
      titre: 'Randonnée au mont Fuji',
      description: 'Départ à 5 h',
      lieu: 'Kawaguchiko',
      auteur: { utilisateurId: a.id, pseudo: a.pseudo },
    });
    expect(Number.isNaN(Date.parse(p.creeLe))).toBe(false);
  });

  it('accepte une proposition sans description ni lieu', async () => {
    const a = await utilisateur();
    const g = await groupe([a]);
    const res = await creer(a.jeton, g, { titre: 'Karaoké', description: '', lieu: null });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ titre: 'Karaoké', description: null, lieu: null });
  });

  it('montre les propositions à tous les membres, avec le nom de l’auteur, la plus récente d’abord', async () => {
    const [a, b] = [await utilisateur(), await utilisateur()];
    const g = await groupe([a, b]);
    expect((await creer(a.jeton, g, { titre: 'Musée Ghibli' })).status).toBe(201);
    expect((await creer(b.jeton, g, { titre: 'Onsen', lieu: 'Hakone' })).status).toBe(201);

    for (const lecteur of [a, b]) {
      const res = await lister(lecteur.jeton, g);
      expect(res.status).toBe(200);
      const { propositions } = res.body as ListePropositions;
      expect(propositions.map((p) => [p.titre, p.auteur.pseudo])).toEqual([
        ['Onsen', b.pseudo],
        ['Musée Ghibli', a.pseudo],
      ]);
    }
  });

  it('n’affiche pas les propositions d’un autre groupe', async () => {
    const a = await utilisateur();
    const [g1, g2] = [await groupe([a]), await groupe([a])];
    await creer(a.jeton, g1, { titre: 'Sushi' });
    const { propositions } = (await lister(a.jeton, g2)).body as ListePropositions;
    expect(propositions).toEqual([]);
  });

  it('montre « Ancien membre » pour l’auteur dont le compte est supprimé', async () => {
    const [a, b] = [await utilisateur(), await utilisateur()];
    const g = await groupe([a, b]);
    await creer(b.jeton, g, { titre: 'Temple' });
    await prisma.utilisateur.update({
      where: { id: b.id },
      data: { pseudo: PSEUDO_ANCIEN_MEMBRE, supprimeLe: new Date() },
    });
    const { propositions } = (await lister(a.jeton, g)).body as ListePropositions;
    expect(propositions[0]?.auteur.pseudo).toBe(PSEUDO_ANCIEN_MEMBRE);
  });

  it('refuse les entrées invalides (titre vide ou trop long, champs en trop)', async () => {
    const a = await utilisateur();
    const g = await groupe([a]);
    for (const corps of [
      {},
      { titre: '   ' },
      { titre: 'a'.repeat(81) },
      { titre: 'Bar', lieu: 'a'.repeat(121) },
      { titre: 'Bar', auteurId: a.id },
      { titre: 'Bar', groupeId: g },
    ]) {
      expect(code(await creer(a.jeton, g, corps))).toBe('ENTREE_INVALIDE');
    }
    expect(await prisma.propositionActivite.count({ where: { groupeId: g } })).toBe(0);
  });

  it('réserve la création et la liste aux membres actifs du groupe', async () => {
    const [a, etranger, parti] = [await utilisateur(), await utilisateur(), await utilisateur()];
    const g = await groupe([a], [parti]);
    for (const intrus of [etranger, parti]) {
      expect(code(await creer(intrus.jeton, g, { titre: 'Intrusion' }))).toBe('ACCES_REFUSE');
      expect(code(await lister(intrus.jeton, g))).toBe('ACCES_REFUSE');
    }
    const sansJeton = await request(app)
      .post(`/api/v1/groupes/${g}/propositions`)
      .send({ titre: 'Intrusion' });
    expect(sansJeton.status).toBe(401);
    expect(code(await lister(a.jeton, 'pas-un-uuid'))).toBe('ENTREE_INVALIDE');
    expect(await prisma.propositionActivite.count({ where: { groupeId: g } })).toBe(0);
  });

  it('limite le nombre de créations par IP', async () => {
    const limitee = creerApplication(creerJournal({ LOG_LEVEL: 'silent' }), (api) => {
      api.use(routesPropositions(new ServicePropositions(prisma), prisma, jetonsAcces, 1));
    });
    const a = await utilisateur();
    const g = await groupe([a]);
    const envoi = () =>
      request(limitee)
        .post(`/api/v1/groupes/${g}/propositions`)
        .set('Authorization', `Bearer ${a.jeton}`)
        .send({ titre: 'Bowling' });
    expect((await envoi()).status).toBe(201);
    expect(code(await envoi().expect(429))).toBe('TROP_DE_TENTATIVES');
  });

  it('laisse l’auteur supprimer sa proposition, qui disparaît pour tous les membres', async () => {
    const [admin, a, b] = [await utilisateur(), await utilisateur(), await utilisateur()];
    const g = await groupe([admin, a, b]);
    const garde = await proposer(admin, g, 'Garde');
    const id = await proposer(a, g, 'Erreur');

    expect((await supprimer(a.jeton, g, id)).status).toBe(204);
    for (const lecteur of [admin, a, b]) {
      const { propositions } = (await lister(lecteur.jeton, g)).body as ListePropositions;
      expect(propositions.map((p) => p.id)).toEqual([garde]);
    }
  });

  it('laisse l’administrateur supprimer la proposition d’un autre membre', async () => {
    const [admin, a] = [await utilisateur(), await utilisateur()];
    const g = await groupe([admin, a]);
    const id = await proposer(a, g);
    expect((await supprimer(admin.jeton, g, id)).status).toBe(204);
    expect(await prisma.propositionActivite.count({ where: { id } })).toBe(0);
  });

  it('indique à chaque lecteur s’il peut supprimer la proposition', async () => {
    const [admin, a, b] = [await utilisateur(), await utilisateur(), await utilisateur()];
    const g = await groupe([admin, a, b]);
    const creee = (await creer(a.jeton, g, { titre: 'Opéra' })).body as Proposition;
    expect(creee.peutSupprimer).toBe(true);
    const vu = async (c: Compte) =>
      ((await lister(c.jeton, g)).body as ListePropositions).propositions[0]?.peutSupprimer;
    expect([await vu(admin), await vu(a), await vu(b)]).toEqual([true, true, false]);
  });

  it('refuse la suppression à un autre membre, un ancien membre ou un étranger au groupe', async () => {
    const [admin, a, b, etranger, parti] = [
      await utilisateur(),
      await utilisateur(),
      await utilisateur(),
      await utilisateur(),
      await utilisateur(),
    ];
    const g = await groupe([admin, a, b], [parti]);
    const id = await proposer(a, g);
    expect(code(await supprimer(b.jeton, g, id).expect(403))).toBe('PROPOSITION_NON_SUPPRIMABLE');
    for (const intrus of [etranger, parti]) {
      expect(code(await supprimer(intrus.jeton, g, id))).toBe('ACCES_REFUSE');
    }
    const sansJeton = await request(app).delete(`/api/v1/groupes/${g}/propositions/${id}`);
    expect(sansJeton.status).toBe(401);
    expect(await prisma.propositionActivite.count({ where: { id } })).toBe(1);
  });

  it('ne supprime pas, par un autre groupe, une proposition qui n’en fait pas partie', async () => {
    const [admin, a] = [await utilisateur(), await utilisateur()];
    const [g1, g2] = [await groupe([a]), await groupe([admin])];
    const id = await proposer(a, g1);
    expect(code(await supprimer(admin.jeton, g2, id).expect(404))).toBe('PROPOSITION_INTROUVABLE');
    expect(await prisma.propositionActivite.count({ where: { id } })).toBe(1);
  });

  it('répond 404 pour une proposition déjà supprimée et refuse un identifiant invalide', async () => {
    const a = await utilisateur();
    const g = await groupe([a]);
    const id = await proposer(a, g);
    expect((await supprimer(a.jeton, g, id)).status).toBe(204);
    expect(code(await supprimer(a.jeton, g, id).expect(404))).toBe('PROPOSITION_INTROUVABLE');
    expect(code(await supprimer(a.jeton, g, 'pas-un-uuid'))).toBe('ENTREE_INVALIDE');
  });

  it('limite les suppressions par IP, avec un compteur distinct de celui des créations', async () => {
    const limitee = creerApplication(creerJournal({ LOG_LEVEL: 'silent' }), (api) => {
      api.use(routesPropositions(new ServicePropositions(prisma), prisma, jetonsAcces, 1));
    });
    const a = await utilisateur();
    const g = await groupe([a]);
    const [id1, id2] = [await proposer(a, g, 'Un'), await proposer(a, g, 'Deux')];
    const supprimerLimite = (id: string) =>
      request(limitee)
        .delete(`/api/v1/groupes/${g}/propositions/${id}`)
        .set('Authorization', `Bearer ${a.jeton}`);
    const creation = await request(limitee)
      .post(`/api/v1/groupes/${g}/propositions`)
      .set('Authorization', `Bearer ${a.jeton}`)
      .send({ titre: 'Trois' });
    expect(creation.status).toBe(201);
    expect((await supprimerLimite(id1)).status).toBe(204);
    expect(code(await supprimerLimite(id2).expect(429))).toBe('TROP_DE_TENTATIVES');
  });
});
