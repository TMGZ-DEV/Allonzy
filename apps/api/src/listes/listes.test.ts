// Tests de la liste commune d'un groupe (T06.3), de l'ajout (T06.1), du retrait (T06.2) et de la coche (T06.5) d'éléments sur la base de test (voir test/base-de-test.ts).
import { randomUUID } from 'node:crypto';

import { ELEMENTS_LISTE_MAX, type ElementListe, type ListeCommune } from '@allonzy/shared';
import type { Express } from 'express';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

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
  const surListeModifiee = vi.fn();
  const jetonsAcces = new JetonsAcces(SECRET);
  const prefixe = `liste-${randomUUID().slice(0, 8)}`;
  const groupeIds: string[] = [];
  let compteur = 0;

  beforeAll(() => {
    prisma = preparerBaseDeTest(url);
    app = creerApplication(creerJournal({ LOG_LEVEL: 'silent' }), (api) => {
      api.use(routesListes(new ServiceListes(prisma, { surListeModifiee }), prisma, jetonsAcces));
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
    expect(liste).toEqual({
      id: expect.any(String) as string,
      groupeId: g,
      creeLe: liste.creeLe,
      elements: [],
    });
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

  const ajouter = (jeton: string, groupeId: string, corps: unknown) =>
    request(app)
      .post(`/api/v1/groupes/${groupeId}/liste/elements`)
      .set('Authorization', `Bearer ${jeton}`)
      .send(corps as object);

  it('ajoute un élément, visible aussitôt par tous les membres, dans l’ordre d’ajout', async () => {
    const [admin, membre] = [await utilisateur(), await utilisateur()];
    const g = await groupe([admin, membre]);
    surListeModifiee.mockClear();

    const res = await ajouter(membre.jeton, g, { libelle: '  Crème solaire  ' });
    expect(res.status).toBe(201);
    const element = res.body as ElementListe;
    expect(element).toEqual({
      id: expect.any(String) as string,
      libelle: 'Crème solaire',
      creeLe: element.creeLe,
      fait: false,
      faitPar: null,
    });
    expect(surListeModifiee).toHaveBeenCalledWith(g);
    expect((await ajouter(admin.jeton, g, { libelle: 'Adaptateur' })).status).toBe(201);

    // L'administrateur voit l'ajout du membre, et inversement.
    for (const lecteur of [admin, membre]) {
      const liste = (await lire(lecteur.jeton, g)).body as ListeCommune;
      expect(liste.elements.map((e) => e.libelle)).toEqual(['Crème solaire', 'Adaptateur']);
    }
  });

  it('exige un libellé valide', async () => {
    const a = await utilisateur();
    const g = await groupe([a]);
    surListeModifiee.mockClear();
    for (const corps of [
      {},
      { libelle: '' },
      { libelle: '   ' },
      { libelle: 12 },
      { libelle: 'x'.repeat(121) },
      { libelle: 'a\u0000b' },
      { libelle: 'Pain', id: randomUUID() },
    ]) {
      const res = await ajouter(a.jeton, g, corps);
      expect(res.status).toBe(400);
      expect(code(res)).toBe('ENTREE_INVALIDE');
    }
    expect((await ajouter(a.jeton, g, { libelle: 'x'.repeat(120) })).status).toBe(201);
    expect(surListeModifiee).toHaveBeenCalledTimes(1);
  });

  it('réserve l’ajout aux membres actifs du groupe', async () => {
    const [a, etranger, parti] = [await utilisateur(), await utilisateur(), await utilisateur()];
    const g = await groupe([a], [parti]);
    for (const intrus of [etranger, parti]) {
      const res = await ajouter(intrus.jeton, g, { libelle: 'Intrus' });
      expect(res.status).toBe(403);
      expect(code(res)).toBe('ACCES_REFUSE');
    }
    expect(
      (await request(app).post(`/api/v1/groupes/${g}/liste/elements`).send({ libelle: 'x' }))
        .status,
    ).toBe(401);
    expect(code(await ajouter(a.jeton, 'pas-un-uuid', { libelle: 'x' }))).toBe('ENTREE_INVALIDE');
    expect(await prisma.elementListe.count({ where: { liste: { groupeId: g } } })).toBe(0);
  });

  it('refuse un élément de plus dans une liste pleine', async () => {
    const a = await utilisateur();
    const g = await groupe([a]);
    const { id } = (await lire(a.jeton, g)).body as ListeCommune;
    await prisma.elementListe.createMany({
      data: Array.from({ length: ELEMENTS_LISTE_MAX }, (_, i) => ({
        listeId: id,
        libelle: `Élément ${String(i)}`,
      })),
    });
    const res = await ajouter(a.jeton, g, { libelle: 'De trop' });
    expect(res.status).toBe(409);
    expect(code(res)).toBe('LISTE_PLEINE');
  });

  it('ne dépasse pas la borne quand des ajouts arrivent ensemble', async () => {
    const a = await utilisateur();
    const g = await groupe([a]);
    const { id } = (await lire(a.jeton, g)).body as ListeCommune;
    await prisma.elementListe.createMany({
      data: Array.from({ length: ELEMENTS_LISTE_MAX - 2 }, (_, i) => ({
        listeId: id,
        libelle: `Élément ${String(i)}`,
      })),
    });
    const statuts = (
      await Promise.all(Array.from({ length: 5 }, () => ajouter(a.jeton, g, { libelle: 'Pain' })))
    ).map((r) => r.status);
    expect(statuts.filter((s) => s === 201)).toHaveLength(2);
    expect(statuts.filter((s) => s === 409)).toHaveLength(3);
    expect(await prisma.elementListe.count({ where: { listeId: id } })).toBe(ELEMENTS_LISTE_MAX);
  });

  const retirer = (jeton: string, groupeId: string, elementId: string) =>
    request(app)
      .delete(`/api/v1/groupes/${groupeId}/liste/elements/${elementId}`)
      .set('Authorization', `Bearer ${jeton}`);

  it('retire un élément, aussitôt absent pour tous les membres', async () => {
    const [admin, membre] = [await utilisateur(), await utilisateur()];
    const g = await groupe([admin, membre]);
    const pain = (await ajouter(admin.jeton, g, { libelle: 'Pain' })).body as ElementListe;
    await ajouter(admin.jeton, g, { libelle: 'Lait' });
    surListeModifiee.mockClear();

    // Un simple membre retire un élément ajouté par l'administrateur.
    const res = await retirer(membre.jeton, g, pain.id);
    expect(res.status).toBe(204);
    expect(surListeModifiee).toHaveBeenCalledWith(g);
    for (const lecteur of [admin, membre]) {
      const liste = (await lire(lecteur.jeton, g)).body as ListeCommune;
      expect(liste.elements.map((e) => e.libelle)).toEqual(['Lait']);
    }

    // Déjà retiré : 404, sans nouvel événement.
    const encore = await retirer(admin.jeton, g, pain.id);
    expect(encore.status).toBe(404);
    expect(code(encore)).toBe('ELEMENT_INTROUVABLE');
    expect(surListeModifiee).toHaveBeenCalledTimes(1);
  });

  it('réserve le retrait aux membres actifs et à la liste du groupe', async () => {
    const [a, b, etranger, parti] = [
      await utilisateur(),
      await utilisateur(),
      await utilisateur(),
      await utilisateur(),
    ];
    const g = await groupe([a], [parti]);
    const autre = await groupe([b]);
    const element = (await ajouter(a.jeton, g, { libelle: 'Pain' })).body as ElementListe;

    for (const intrus of [etranger, parti]) {
      const res = await retirer(intrus.jeton, g, element.id);
      expect(res.status).toBe(403);
      expect(code(res)).toBe('ACCES_REFUSE');
    }
    // Membre d'un autre groupe qui vise l'élément par son propre groupe.
    const detour = await retirer(b.jeton, autre, element.id);
    expect(detour.status).toBe(404);
    expect(code(detour)).toBe('ELEMENT_INTROUVABLE');
    expect(
      (await request(app).delete(`/api/v1/groupes/${g}/liste/elements/${element.id}`)).status,
    ).toBe(401);
    expect(code(await retirer(a.jeton, g, 'pas-un-uuid'))).toBe('ENTREE_INVALIDE');
    expect(await prisma.elementListe.count({ where: { id: element.id } })).toBe(1);
  });

  const cocher = (jeton: string, groupeId: string, elementId: string, corps: unknown) =>
    request(app)
      .patch(`/api/v1/groupes/${groupeId}/liste/elements/${elementId}`)
      .set('Authorization', `Bearer ${jeton}`)
      .send(corps as object);

  it('coche un élément au nom du membre, visible par tous, et le passe en bas', async () => {
    const [admin, membre] = [await utilisateur(), await utilisateur()];
    const g = await groupe([admin, membre]);
    const pain = (await ajouter(admin.jeton, g, { libelle: 'Pain' })).body as ElementListe;
    await ajouter(admin.jeton, g, { libelle: 'Lait' });
    await ajouter(admin.jeton, g, { libelle: 'Œufs' });
    expect(pain).toMatchObject({ fait: false, faitPar: null });
    surListeModifiee.mockClear();

    const res = await cocher(membre.jeton, g, pain.id, { fait: true });
    expect(res.status).toBe(200);
    const pseudoMembre = (await prisma.utilisateur.findUniqueOrThrow({ where: { id: membre.id } }))
      .pseudo;
    expect(res.body).toEqual({
      ...pain,
      fait: true,
      faitPar: { utilisateurId: membre.id, pseudo: pseudoMembre },
    });
    expect(surListeModifiee).toHaveBeenCalledWith(g);
    for (const lecteur of [admin, membre]) {
      const liste = (await lire(lecteur.jeton, g)).body as ListeCommune;
      expect(liste.elements.map((e) => [e.libelle, e.faitPar?.pseudo ?? null])).toEqual([
        ['Lait', null],
        ['Œufs', null],
        ['Pain', pseudoMembre],
      ]);
    }

    // Décoché, par un autre membre : il reprend sa place, sans personne attaché.
    const decoche = await cocher(admin.jeton, g, pain.id, { fait: false });
    expect(decoche.status).toBe(200);
    expect(decoche.body).toMatchObject({ fait: false, faitPar: null });
    const liste = (await lire(membre.jeton, g)).body as ListeCommune;
    expect(liste.elements.map((e) => e.libelle)).toEqual(['Pain', 'Lait', 'Œufs']);
  });

  it('garde le premier qui a coché, et répond 404 pour un élément retiré', async () => {
    const [a, b] = [await utilisateur(), await utilisateur()];
    const g = await groupe([a, b]);
    const pain = (await ajouter(a.jeton, g, { libelle: 'Pain' })).body as ElementListe;
    await cocher(a.jeton, g, pain.id, { fait: true }).expect(200);
    surListeModifiee.mockClear();

    // B n'a pas encore vu la coche de A : rien ne change, sans nouvel événement.
    const encore = await cocher(b.jeton, g, pain.id, { fait: true });
    expect(encore.status).toBe(200);
    expect((encore.body as ElementListe).faitPar?.utilisateurId).toBe(a.id);
    expect(surListeModifiee).not.toHaveBeenCalled();

    await retirer(a.jeton, g, pain.id).expect(204);
    const retire = await cocher(b.jeton, g, pain.id, { fait: false });
    expect(retire.status).toBe(404);
    expect(code(retire)).toBe('ELEMENT_INTROUVABLE');
  });

  it('garde l’élément coché quand le compte qui l’a coché disparaît', async () => {
    const [a, b] = [await utilisateur(), await utilisateur()];
    const g = await groupe([a, b]);
    const pain = (await ajouter(a.jeton, g, { libelle: 'Pain' })).body as ElementListe;
    await cocher(b.jeton, g, pain.id, { fait: true }).expect(200);
    // Comptes jamais effacés en pratique (anonymisés, T01.2) : la clé étrangère reste sûre.
    await prisma.membre.deleteMany({ where: { utilisateurId: b.id } });
    await prisma.utilisateur.delete({ where: { id: b.id } });
    const liste = (await lire(a.jeton, g)).body as ListeCommune;
    expect(liste.elements[0]).toMatchObject({ fait: true, faitPar: null });
  });

  it('exige un corps de coche valide', async () => {
    const a = await utilisateur();
    const g = await groupe([a]);
    const pain = (await ajouter(a.jeton, g, { libelle: 'Pain' })).body as ElementListe;
    for (const corps of [{}, { fait: 'oui' }, { fait: true, faitParId: randomUUID() }]) {
      const res = await cocher(a.jeton, g, pain.id, corps);
      expect(res.status).toBe(400);
      expect(code(res)).toBe('ENTREE_INVALIDE');
    }
    expect(await prisma.elementListe.findUniqueOrThrow({ where: { id: pain.id } })).toMatchObject({
      fait: false,
      faitParId: null,
    });
  });

  it('réserve la coche aux membres actifs et à la liste du groupe', async () => {
    const [a, b, etranger, parti] = [
      await utilisateur(),
      await utilisateur(),
      await utilisateur(),
      await utilisateur(),
    ];
    const g = await groupe([a], [parti]);
    const autre = await groupe([b]);
    const element = (await ajouter(a.jeton, g, { libelle: 'Pain' })).body as ElementListe;

    for (const intrus of [etranger, parti]) {
      const res = await cocher(intrus.jeton, g, element.id, { fait: true });
      expect(res.status).toBe(403);
      expect(code(res)).toBe('ACCES_REFUSE');
    }
    const detour = await cocher(b.jeton, autre, element.id, { fait: true });
    expect(detour.status).toBe(404);
    expect(code(detour)).toBe('ELEMENT_INTROUVABLE');
    expect(
      (
        await request(app)
          .patch(`/api/v1/groupes/${g}/liste/elements/${element.id}`)
          .send({ fait: true })
      ).status,
    ).toBe(401);
    expect(code(await cocher(a.jeton, g, 'pas-un-uuid', { fait: true }))).toBe('ENTREE_INVALIDE');
    expect(
      await prisma.elementListe.findUniqueOrThrow({ where: { id: element.id } }),
    ).toMatchObject({ fait: false, faitParId: null });
  });

  it('limite le nombre d’ajouts par IP', async () => {
    const limitee = creerApplication(creerJournal({ LOG_LEVEL: 'silent' }), (api) => {
      api.use(routesListes(new ServiceListes(prisma), prisma, jetonsAcces, 1));
    });
    const a = await utilisateur();
    const g = await groupe([a]);
    const envoi = () =>
      request(limitee)
        .post(`/api/v1/groupes/${g}/liste/elements`)
        .set('Authorization', `Bearer ${a.jeton}`)
        .send({ libelle: 'Pain' });
    await envoi().expect(201);
    expect(code(await envoi().expect(429))).toBe('TROP_DE_TENTATIVES');
  });

  it('limite le nombre de retraits par IP', async () => {
    const limitee = creerApplication(creerJournal({ LOG_LEVEL: 'silent' }), (api) => {
      api.use(routesListes(new ServiceListes(prisma), prisma, jetonsAcces, 1));
    });
    const a = await utilisateur();
    const g = await groupe([a]);
    const [pain, lait] = [
      (await ajouter(a.jeton, g, { libelle: 'Pain' })).body as ElementListe,
      (await ajouter(a.jeton, g, { libelle: 'Lait' })).body as ElementListe,
    ];
    const envoi = (elementId: string) =>
      request(limitee)
        .delete(`/api/v1/groupes/${g}/liste/elements/${elementId}`)
        .set('Authorization', `Bearer ${a.jeton}`);
    await envoi(pain.id).expect(204);
    expect(code(await envoi(lait.id).expect(429))).toBe('TROP_DE_TENTATIVES');
    expect(await prisma.elementListe.count({ where: { id: lait.id } })).toBe(1);
  });

  it('supprime les éléments avec la liste de leur groupe', async () => {
    const a = await utilisateur();
    const g = await groupe([a]);
    const { id } = (await ajouter(a.jeton, g, { libelle: 'Pain' })).body as ElementListe;
    await prisma.groupe.delete({ where: { id: g } });
    expect(await prisma.elementListe.findUnique({ where: { id } })).toBeNull();
  });
});
