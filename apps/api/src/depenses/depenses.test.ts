// Tests de la création, de la liste (T04.1), du détail (T04.2), des soldes (T04.4), de la modification et de la suppression (T04.5) des dépenses sur la base de test (voir test/base-de-test.ts).
import { randomUUID } from 'node:crypto';

import type { Depense, ListeDepenses, ListeRemboursements, ListeSoldes } from '@allonzy/shared';
import type { Express } from 'express';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { creerApplication } from '../application';
import { JetonsAcces } from '../auth/jetons';
import { type PrismaClient, RoleMembre } from '../base';
import type { CorpsErreur } from '../erreurs';
import { creerJournal } from '../journal';
import { preparerBaseDeTest, urlDeTest } from '../test/base-de-test';
import { routesDepenses } from './routes';
import { ServiceDepenses } from './service';

const url = urlDeTest();
const SECRET = 'secret-de-test-'.padEnd(48, 'x');
const code = (res: { body: unknown }) => (res.body as CorpsErreur).erreur.code;

describe.skipIf(!url)('dépenses d’un groupe (allonzy_test)', () => {
  let prisma: PrismaClient;
  let app: Express;
  const jetonsAcces = new JetonsAcces(SECRET);
  const prefixe = `dep-${randomUUID().slice(0, 8)}`;
  const groupeIds: string[] = [];
  let compteur = 0;

  beforeAll(() => {
    prisma = preparerBaseDeTest(url);
    app = creerApplication(creerJournal({ LOG_LEVEL: 'silent' }), (api) => {
      api.use(routesDepenses(new ServiceDepenses(prisma), prisma, jetonsAcces, 1000));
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

  async function utilisateur({ supprime = false } = {}): Promise<Compte> {
    compteur += 1;
    const pseudo = `${prefixe}-U${String(compteur)}`;
    const u = await prisma.utilisateur.create({
      data: {
        pseudo,
        pseudoCle: pseudo.toLowerCase(),
        profilCreeLe: new Date(),
        supprimeLe: supprime ? new Date() : null,
      },
      select: { id: true },
    });
    return { id: u.id, pseudo, jeton: await jetonsAcces.signer(u.id) };
  }

  /** Groupe dont le premier compte est administrateur ; `partis` ont quitté le groupe. */
  async function groupe(membres: Compte[], partis: Compte[] = [], devise = 'EUR') {
    const g = await prisma.groupe.create({
      data: {
        nom: 'Voyage test',
        paysCode: 'JP',
        devise,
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
      .post(`/api/v1/groupes/${groupeId}/depenses`)
      .set('Authorization', `Bearer ${jeton}`)
      .send(corps);

  const lister = (jeton: string, groupeId: string) =>
    request(app)
      .get(`/api/v1/groupes/${groupeId}/depenses`)
      .set('Authorization', `Bearer ${jeton}`);

  it('crée une dépense répartie à parts égales, dans la devise du groupe', async () => {
    const [a, b, c] = [await utilisateur(), await utilisateur(), await utilisateur()];
    const g = await groupe([a, b, c], [], 'CHF');

    const res = await creer(b.jeton, g, {
      titre: ' Restaurant ',
      montantCentimes: 1000,
      payeurId: a.id,
      participantIds: [c.id, a.id, b.id],
      date: '2027-04-03',
    });

    expect(res.status).toBe(201);
    const depense = res.body as Depense;
    expect(depense).toMatchObject({
      titre: 'Restaurant',
      montantCentimes: 1000,
      devise: 'CHF',
      date: '2027-04-03',
      payeur: { utilisateurId: a.id, pseudo: a.pseudo },
    });
    const parts = depense.participants.map((p) => p.partCentimes);
    expect(parts.reduce((x, y) => x + y, 0)).toBe(1000);
    expect([...parts].sort()).toEqual([333, 333, 334]);
    expect(depense.participants.map((p) => p.utilisateurId).sort()).toEqual(
      [a.id, b.id, c.id].sort(),
    );
    const enBase = await prisma.depense.findUnique({
      where: { id: depense.id },
      select: { creeParId: true },
    });
    expect(enBase?.creeParId).toBe(b.id);
  });

  it('pose la date du jour par défaut et accepte un payeur qui ne participe pas', async () => {
    const [a, b] = [await utilisateur(), await utilisateur()];
    const g = await groupe([a, b]);

    const res = await creer(a.jeton, g, {
      titre: 'Cadeau',
      montantCentimes: 2550,
      payeurId: a.id,
      participantIds: [b.id],
    });

    expect(res.status).toBe(201);
    expect((res.body as Depense).date).toBe(new Date().toISOString().slice(0, 10));
    expect((res.body as Depense).participants).toEqual([
      { utilisateurId: b.id, pseudo: b.pseudo, partCentimes: 2550 },
    ]);
  });

  const lire = (jeton: string, groupeId: string, depenseId: string) =>
    request(app)
      .get(`/api/v1/groupes/${groupeId}/depenses/${depenseId}`)
      .set('Authorization', `Bearer ${jeton}`);

  it('montre le détail d’une dépense : titre, montant, payeur, parts et date', async () => {
    const [a, b, c] = [await utilisateur(), await utilisateur(), await utilisateur()];
    const g = await groupe([a, b, c]);
    const creee = (
      await creer(a.jeton, g, {
        titre: 'Taxi',
        montantCentimes: 1000,
        payeurId: b.id,
        participantIds: [a.id, b.id, c.id],
        date: '2027-04-03',
      })
    ).body as Depense;

    const res = await lire(c.jeton, g, creee.id);
    expect(res.status).toBe(200);
    const depense = res.body as Depense;
    // c n’est ni l’auteur ni l’administrateur : il ne peut pas la modifier.
    expect(depense).toEqual({ ...creee, peutModifier: false });
    expect(depense).toMatchObject({
      titre: 'Taxi',
      montantCentimes: 1000,
      devise: 'EUR',
      date: '2027-04-03',
      payeur: { utilisateurId: b.id, pseudo: b.pseudo },
    });
    expect(depense.participants.map((p) => p.partCentimes).sort()).toEqual([333, 333, 334]);
    expect(JSON.stringify(depense)).not.toMatch(/email|motDePasse/);
  });

  it('cache le détail aux non-membres et les dépenses d’un autre groupe', async () => {
    const [a, b, etranger, parti] = [
      await utilisateur(),
      await utilisateur(),
      await utilisateur(),
      await utilisateur(),
    ];
    const g = await groupe([a], [parti]);
    const autre = await groupe([b]);
    const corps = { titre: 'Musée', montantCentimes: 900, payeurId: a.id, participantIds: [a.id] };
    const { id } = (await creer(a.jeton, g, corps)).body as Depense;

    for (const intrus of [etranger, parti]) {
      expect(code(await lire(intrus.jeton, g, id))).toBe('ACCES_REFUSE');
    }
    // Membre d'un autre groupe : la dépense passée par son groupe reste introuvable.
    const croise = await lire(b.jeton, autre, id);
    expect(croise.status).toBe(404);
    expect(code(croise)).toBe('DEPENSE_INTROUVABLE');
    expect(code(await lire(a.jeton, g, randomUUID()))).toBe('DEPENSE_INTROUVABLE');
    expect(code(await lire(a.jeton, g, 'pas-un-uuid'))).toBe('ENTREE_INVALIDE');
    const sansJeton = await request(app).get(`/api/v1/groupes/${g}/depenses/${id}`);
    expect(sansJeton.status).toBe(401);
  });

  it('montre la dépense dans la liste du groupe, la plus récente d’abord', async () => {
    const [a, b] = [await utilisateur(), await utilisateur()];
    const g = await groupe([a, b]);
    const corps = { montantCentimes: 500, payeurId: a.id, participantIds: [a.id, b.id] };
    await creer(a.jeton, g, { ...corps, titre: 'Ancienne', date: '2027-04-01' });
    await creer(a.jeton, g, { ...corps, titre: 'Récente', date: '2027-04-05' });

    const res = await lister(b.jeton, g);
    expect(res.status).toBe(200);
    const liste = res.body as ListeDepenses;
    expect(liste.devise).toBe('EUR');
    expect(liste.depenses.map((d) => d.titre)).toEqual(['Récente', 'Ancienne']);
    // Aucune donnée de compte au-delà du pseudo.
    expect(JSON.stringify(liste)).not.toMatch(/email|motDePasse/);
  });

  it('donne le coût total du voyage, mis à jour à chaque dépense', async () => {
    const [a, b] = [await utilisateur(), await utilisateur()];
    const [g, autre] = [await groupe([a, b]), await groupe([a])];
    const total = async (groupeId: string) =>
      ((await lister(a.jeton, groupeId)).body as ListeDepenses).totalCentimes;
    expect(await total(g)).toBe(0);

    const corps = { titre: 'Repas', date: '2027-04-01', payeurId: a.id };
    await creer(a.jeton, g, { ...corps, montantCentimes: 1000, participantIds: [a.id, b.id] });
    expect(await total(g)).toBe(1000);
    await creer(a.jeton, g, { ...corps, montantCentimes: 333, participantIds: [a.id] });
    expect(await total(g)).toBe(1333);
    // Les dépenses d'un autre groupe ne comptent pas.
    await creer(a.jeton, autre, { ...corps, montantCentimes: 5000, participantIds: [a.id] });
    expect(await total(g)).toBe(1333);

    // Le total est donné dans la devise du groupe.
    const enDollars = await groupe([a], [], 'USD');
    await creer(a.jeton, enDollars, { ...corps, montantCentimes: 250, participantIds: [a.id] });
    const liste = (await lister(a.jeton, enDollars)).body as ListeDepenses;
    expect([liste.devise, liste.totalCentimes]).toEqual(['USD', 250]);
  });

  it('refuse un payeur ou un participant hors du groupe, parti ou supprimé', async () => {
    const [a, b] = [await utilisateur(), await utilisateur()];
    const [etranger, parti, supprime] = [
      await utilisateur(),
      await utilisateur(),
      await utilisateur({ supprime: true }),
    ];
    const g = await groupe([a, b, supprime], [parti]);

    for (const intrus of [etranger, parti, supprime]) {
      const commeParticipant = await creer(a.jeton, g, {
        titre: 'Taxi',
        montantCentimes: 1200,
        payeurId: a.id,
        participantIds: [a.id, intrus.id],
      });
      expect(commeParticipant.status).toBe(422);
      expect(code(commeParticipant)).toBe('HORS_GROUPE');
      const commePayeur = await creer(a.jeton, g, {
        titre: 'Taxi',
        montantCentimes: 1200,
        payeurId: intrus.id,
        participantIds: [a.id],
      });
      expect(code(commePayeur)).toBe('HORS_GROUPE');
    }
    expect(await prisma.depense.count({ where: { groupeId: g } })).toBe(0);
  });

  it('refuse les entrées invalides (montant, titre, participants, champs en trop)', async () => {
    const a = await utilisateur();
    const g = await groupe([a]);
    const valide = { titre: 'Café', montantCentimes: 350, payeurId: a.id, participantIds: [a.id] };

    for (const corps of [
      { ...valide, montantCentimes: 0 },
      { ...valide, montantCentimes: -350 },
      { ...valide, montantCentimes: 3.505 },
      { ...valide, titre: '' },
      { ...valide, participantIds: [] },
      { ...valide, payeurId: undefined },
      { ...valide, devise: 'USD' },
      { ...valide, creeParId: a.id },
    ]) {
      const res = await creer(a.jeton, g, corps);
      expect(res.status).toBe(400);
      expect(code(res)).toBe('ENTREE_INVALIDE');
    }
    expect(await prisma.depense.count({ where: { groupeId: g } })).toBe(0);
  });

  it('réserve la création et la liste aux membres actifs du groupe', async () => {
    const [a, etranger, parti] = [await utilisateur(), await utilisateur(), await utilisateur()];
    const g = await groupe([a], [parti]);
    const corps = { titre: 'Musée', montantCentimes: 900, payeurId: a.id, participantIds: [a.id] };

    for (const intrus of [etranger, parti]) {
      expect(code(await creer(intrus.jeton, g, corps))).toBe('ACCES_REFUSE');
      expect(code(await lister(intrus.jeton, g))).toBe('ACCES_REFUSE');
    }
    const sansJeton = await request(app).post(`/api/v1/groupes/${g}/depenses`).send(corps);
    expect(sansJeton.status).toBe(401);
    expect(code(await lister(a.jeton, 'pas-un-uuid'))).toBe('ENTREE_INVALIDE');
    expect(await prisma.depense.count({ where: { groupeId: g } })).toBe(0);
  });

  const lireSoldes = (jeton: string, groupeId: string) =>
    request(app).get(`/api/v1/groupes/${groupeId}/soldes`).set('Authorization', `Bearer ${jeton}`);

  /** Groupe aux arrivées échelonnées, dans l'ordre de `membres` (le premier est administrateur). */
  async function groupeOrdonne(membres: Compte[]) {
    const g = await groupe([]);
    await prisma.membre.createMany({
      data: membres.map((m, i) => ({
        groupeId: g,
        utilisateurId: m.id,
        role: i === 0 ? RoleMembre.ADMIN : RoleMembre.MEMBRE,
        rejointLe: new Date(Date.UTC(2026, 0, 1 + i)),
      })),
    });
    return g;
  }

  const parUtilisateur = (corps: ListeSoldes) =>
    Object.fromEntries(corps.soldes.map((s) => [s.utilisateurId, s.soldeCentimes]));

  it('donne les centimes en trop dans l’ordre d’arrivée : 10 € / 3 = 3,34 + 3,33 + 3,33', async () => {
    const [a, b, c] = [await utilisateur(), await utilisateur(), await utilisateur()];
    // c arrive le premier, puis a, puis b : c doit 3,34 €, quel que soit l'ordre envoyé.
    const g = await groupeOrdonne([c, a, b]);

    const res = await creer(b.jeton, g, {
      titre: 'Taxi',
      montantCentimes: 1000,
      payeurId: a.id,
      participantIds: [b.id, a.id, c.id],
    });
    expect(res.status).toBe(201);
    const parts = Object.fromEntries(
      (res.body as Depense).participants.map((p) => [p.utilisateurId, p.partCentimes]),
    );
    expect(parts).toEqual({ [c.id]: 334, [a.id]: 333, [b.id]: 333 });

    const soldes = await lireSoldes(c.jeton, g);
    expect(soldes.status).toBe(200);
    const corps = soldes.body as ListeSoldes;
    expect(corps.devise).toBe('EUR');
    expect(corps.soldes.map((s) => s.utilisateurId)).toEqual([c.id, a.id, b.id]);
    expect(parUtilisateur(corps)).toEqual({ [c.id]: -334, [a.id]: 667, [b.id]: -333 });
    expect(corps.soldes.reduce((t, s) => t + s.soldeCentimes, 0)).toBe(0);
    expect(corps.soldes[0]).toEqual({
      utilisateurId: c.id,
      pseudo: c.pseudo,
      soldeCentimes: -334,
      parti: false,
    });
  });

  it('met les soldes à jour après chaque dépense et garde celui d’un membre parti', async () => {
    const [a, b, c] = [await utilisateur(), await utilisateur(), await utilisateur()];
    const g = await groupeOrdonne([a, b, c]);

    const avant = (await lireSoldes(a.jeton, g)).body as ListeSoldes;
    expect(parUtilisateur(avant)).toEqual({ [a.id]: 0, [b.id]: 0, [c.id]: 0 });

    await creer(a.jeton, g, {
      titre: 'Hôtel',
      montantCentimes: 9001,
      payeurId: c.id,
      participantIds: [a.id, b.id, c.id],
    });
    await creer(a.jeton, g, {
      titre: 'Glaces',
      montantCentimes: 701,
      payeurId: a.id,
      participantIds: [b.id, c.id],
    });
    const apres = (await lireSoldes(b.jeton, g)).body as ListeSoldes;
    // Hôtel : 30,01 + 30,00 + 30,00 ; glaces : 3,51 + 3,50.
    expect(parUtilisateur(apres)).toEqual({ [a.id]: -2300, [b.id]: -3351, [c.id]: 5651 });

    await prisma.membre.update({
      where: { groupeId_utilisateurId: { groupeId: g, utilisateurId: c.id } },
      data: { partiLe: new Date() },
    });
    const sansC = (await lireSoldes(a.jeton, g)).body as ListeSoldes;
    expect(sansC.soldes.find((s) => s.utilisateurId === c.id)).toMatchObject({
      soldeCentimes: 5651,
      parti: true,
    });
    expect(sansC.soldes.reduce((t, s) => t + s.soldeCentimes, 0)).toBe(0);
  });

  it('réserve les soldes aux membres actifs du groupe', async () => {
    const [a, etranger, parti] = [await utilisateur(), await utilisateur(), await utilisateur()];
    const g = await groupe([a], [parti]);

    for (const intrus of [etranger, parti]) {
      expect(code(await lireSoldes(intrus.jeton, g))).toBe('ACCES_REFUSE');
    }
    expect((await request(app).get(`/api/v1/groupes/${g}/soldes`)).status).toBe(401);
    expect(code(await lireSoldes(a.jeton, 'pas-un-uuid'))).toBe('ENTREE_INVALIDE');
  });

  const lireRemboursements = (jeton: string, groupeId: string) =>
    request(app)
      .get(`/api/v1/groupes/${groupeId}/remboursements`)
      .set('Authorization', `Bearer ${jeton}`);

  it('liste qui rembourse qui, en équilibrant les soldes au centime près', async () => {
    const [a, b, c, d] = [
      await utilisateur(),
      await utilisateur(),
      await utilisateur(),
      await utilisateur(),
    ];
    const g = await groupeOrdonne([a, b, c, d]);

    const vide = await lireRemboursements(b.jeton, g);
    expect(vide.status).toBe(200);
    expect(vide.body).toEqual({ devise: 'EUR', remboursements: [] });

    await creer(a.jeton, g, {
      titre: 'Hôtel',
      montantCentimes: 9001,
      payeurId: c.id,
      participantIds: [a.id, b.id, c.id, d.id],
    });
    await creer(a.jeton, g, {
      titre: 'Glaces',
      montantCentimes: 701,
      payeurId: a.id,
      participantIds: [b.id, c.id],
    });
    // Le payeur c part : il garde sa créance et reste dans les remboursements.
    await prisma.membre.update({
      where: { groupeId_utilisateurId: { groupeId: g, utilisateurId: c.id } },
      data: { partiLe: new Date() },
    });

    const soldes = parUtilisateur((await lireSoldes(a.jeton, g)).body as ListeSoldes);
    const res = await lireRemboursements(a.jeton, g);
    expect(res.status).toBe(200);
    const corps = res.body as ListeRemboursements;
    expect(corps.devise).toBe('EUR');
    // Hôtel : 22,51 + 22,50 × 3 ; glaces (payées par a) : 3,51 + 3,50.
    expect(soldes).toEqual({ [a.id]: -1550, [b.id]: -2601, [c.id]: 6401, [d.id]: -2250 });
    expect(
      corps.remboursements.map((r) => [r.de.utilisateurId, r.a.utilisateurId, r.montantCentimes]),
    ).toEqual([
      [b.id, c.id, 2601],
      [d.id, c.id, 2250],
      [a.id, c.id, 1550],
    ]);
    expect(corps.remboursements[0]).toEqual({
      de: { utilisateurId: b.id, pseudo: b.pseudo, parti: false },
      a: { utilisateurId: c.id, pseudo: c.pseudo, parti: true },
      montantCentimes: 2601,
    });
    const net: Record<string, number> = Object.fromEntries(
      Object.keys(soldes).map((id) => [id, 0]),
    );
    for (const r of corps.remboursements) {
      net[r.a.utilisateurId] = (net[r.a.utilisateurId] ?? 0) + r.montantCentimes;
      net[r.de.utilisateurId] = (net[r.de.utilisateurId] ?? 0) - r.montantCentimes;
    }
    expect(net).toEqual(soldes);
  });

  it('réserve les remboursements aux membres actifs du groupe', async () => {
    const [a, etranger, parti] = [await utilisateur(), await utilisateur(), await utilisateur()];
    const g = await groupe([a], [parti]);

    for (const intrus of [etranger, parti]) {
      expect(code(await lireRemboursements(intrus.jeton, g))).toBe('ACCES_REFUSE');
    }
    expect((await request(app).get(`/api/v1/groupes/${g}/remboursements`)).status).toBe(401);
    expect(code(await lireRemboursements(a.jeton, 'pas-un-uuid'))).toBe('ENTREE_INVALIDE');
  });

  describe('remboursement effectué (T04.7)', () => {
    const rembourser = (jeton: string, groupeId: string, corps: object) =>
      request(app)
        .post(`/api/v1/groupes/${groupeId}/remboursements`)
        .set('Authorization', `Bearer ${jeton}`)
        .send(corps);

    /** a a payé 30 € pour a, b et c : b et c doivent chacun 10 € à a. */
    async function scene() {
      const [a, b, c] = [await utilisateur(), await utilisateur(), await utilisateur()];
      const g = await groupeOrdonne([a, b, c]);
      await creer(a.jeton, g, {
        titre: 'Musée',
        montantCentimes: 3000,
        payeurId: a.id,
        participantIds: [a.id, b.id, c.id],
      });
      return { a, b, c, g };
    }

    it('enregistre un transfert marqué par le payeur ou le bénéficiaire et met à jour les soldes', async () => {
      const { a, b, c, g } = await scene();

      const res = await rembourser(b.jeton, g, { deId: b.id, aId: a.id, montantCentimes: 1000 });
      expect(res.status).toBe(201);
      expect(res.body).toMatchObject({
        de: { utilisateurId: b.id, pseudo: b.pseudo },
        a: { utilisateurId: a.id, pseudo: a.pseudo },
        montantCentimes: 1000,
        devise: 'EUR',
      });
      // Le bénéficiaire marque l'autre remboursement, partiel.
      expect(
        (await rembourser(a.jeton, g, { deId: c.id, aId: a.id, montantCentimes: 400 })).status,
      ).toBe(201);

      const soldes = parUtilisateur((await lireSoldes(c.jeton, g)).body as ListeSoldes);
      expect(soldes).toEqual({ [a.id]: 600, [b.id]: 0, [c.id]: -600 });
      const restants = (await lireRemboursements(c.jeton, g)).body as ListeRemboursements;
      expect(
        restants.remboursements.map((r) => [
          r.de.utilisateurId,
          r.a.utilisateurId,
          r.montantCentimes,
        ]),
      ).toEqual([[c.id, a.id, 600]]);
      // Le coût total du voyage ne compte pas les remboursements.
      expect(((await lister(a.jeton, g)).body as ListeDepenses).totalCentimes).toBe(3000);
      const enBase = await prisma.remboursement.findMany({
        where: { groupeId: g },
        select: { creeParId: true },
        orderBy: { creeLe: 'asc' },
      });
      expect(enBase.map((r) => r.creeParId)).toEqual([b.id, a.id]);
    });

    it('solde les comptes quand tous les remboursements sont faits', async () => {
      const { a, b, c, g } = await scene();
      await rembourser(b.jeton, g, { deId: b.id, aId: a.id, montantCentimes: 1000 });
      await rembourser(c.jeton, g, { deId: c.id, aId: a.id, montantCentimes: 1000 });

      const soldes = (await lireSoldes(a.jeton, g)).body as ListeSoldes;
      expect(soldes.soldes.every((s) => s.soldeCentimes === 0)).toBe(true);
      expect((await lireRemboursements(a.jeton, g)).body).toEqual({
        devise: 'EUR',
        remboursements: [],
      });
    });

    it('refuse un remboursement qui dépasse la dette, même envoyé deux fois en même temps', async () => {
      const { a, b, c, g } = await scene();

      const trop = await rembourser(b.jeton, g, { deId: b.id, aId: a.id, montantCentimes: 1001 });
      expect(trop.status).toBe(409);
      expect(code(trop)).toBe('REMBOURSEMENT_TROP_ELEVE');
      // c ne doit rien à b : b n'a rien à recevoir.
      expect(
        code(await rembourser(c.jeton, g, { deId: c.id, aId: b.id, montantCentimes: 100 })),
      ).toBe('REMBOURSEMENT_TROP_ELEVE');

      const corps = { deId: b.id, aId: a.id, montantCentimes: 1000 };
      const statuts = (
        await Promise.all([rembourser(b.jeton, g, corps), rembourser(a.jeton, g, corps)])
      ).map((r) => r.status);
      expect(statuts.sort()).toEqual([201, 409]);
      expect(await prisma.remboursement.count({ where: { groupeId: g } })).toBe(1);
    });

    it('réserve le marquage au payeur et au bénéficiaire, membres du groupe', async () => {
      const { a, b, c, g } = await scene();
      const etranger = await utilisateur();

      const tiers = await rembourser(c.jeton, g, { deId: b.id, aId: a.id, montantCentimes: 100 });
      expect(tiers.status).toBe(403);
      expect(code(tiers)).toBe('REMBOURSEMENT_NON_AUTORISE');
      expect(
        code(
          await rembourser(etranger.jeton, g, { deId: etranger.id, aId: a.id, montantCentimes: 1 }),
        ),
      ).toBe('ACCES_REFUSE');
      const horsGroupe = await rembourser(a.jeton, g, {
        deId: etranger.id,
        aId: a.id,
        montantCentimes: 100,
      });
      expect(horsGroupe.status).toBe(422);
      expect(code(horsGroupe)).toBe('HORS_GROUPE');
      expect((await request(app).post(`/api/v1/groupes/${g}/remboursements`).send({})).status).toBe(
        401,
      );
      expect(await prisma.remboursement.count({ where: { groupeId: g } })).toBe(0);
    });

    it('refuse une entrée invalide', async () => {
      const { a, b, g } = await scene();
      for (const corps of [
        { deId: b.id, aId: b.id, montantCentimes: 100 },
        { deId: b.id, aId: a.id, montantCentimes: 0 },
        { deId: b.id, aId: a.id, montantCentimes: 10.5 },
        { deId: b.id, aId: a.id, montantCentimes: 100, devise: 'USD' },
        { deId: 'pas-un-uuid', aId: a.id, montantCentimes: 100 },
      ]) {
        expect(code(await rembourser(b.jeton, g, corps))).toBe('ENTREE_INVALIDE');
      }
    });

    it('garde le remboursement d’un membre parti dans les soldes', async () => {
      const { a, b, g } = await scene();
      await rembourser(b.jeton, g, { deId: b.id, aId: a.id, montantCentimes: 1000 });
      await prisma.membre.update({
        where: { groupeId_utilisateurId: { groupeId: g, utilisateurId: b.id } },
        data: { partiLe: new Date() },
      });
      const soldes = parUtilisateur((await lireSoldes(a.jeton, g)).body as ListeSoldes);
      expect(soldes[b.id]).toBe(0);
      expect(soldes[a.id]).toBe(1000);
    });
  });

  const modifier = (jeton: string, groupeId: string, depenseId: string, corps: object) =>
    request(app)
      .put(`/api/v1/groupes/${groupeId}/depenses/${depenseId}`)
      .set('Authorization', `Bearer ${jeton}`)
      .send(corps);

  const supprimer = (jeton: string, groupeId: string, depenseId: string) =>
    request(app)
      .delete(`/api/v1/groupes/${groupeId}/depenses/${depenseId}`)
      .set('Authorization', `Bearer ${jeton}`);

  describe('modification et suppression (T04.5)', () => {
    /** a administrateur, b auteur de la dépense, c simple membre. */
    async function scene() {
      const [a, b, c] = [await utilisateur(), await utilisateur(), await utilisateur()];
      const g = await groupeOrdonne([a, b, c]);
      const depense = (
        await creer(b.jeton, g, {
          titre: 'Taxi',
          montantCentimes: 3000,
          payeurId: b.id,
          participantIds: [a.id, b.id, c.id],
          date: '2027-04-02',
        })
      ).body as Depense;
      return { a, b, c, g, depense };
    }

    it('indique qui peut modifier : l’auteur et l’administrateur', async () => {
      const { a, b, c, g, depense } = await scene();
      expect(depense.peutModifier).toBe(true);
      const vu = async (jeton: string) =>
        ((await lister(jeton, g)).body as ListeDepenses).depenses[0]?.peutModifier;
      expect(await vu(a.jeton)).toBe(true);
      expect(await vu(b.jeton)).toBe(true);
      expect(await vu(c.jeton)).toBe(false);
    });

    it('modifie la dépense, recalcule les parts et les soldes', async () => {
      const { a, b, c, g, depense } = await scene();
      const res = await modifier(b.jeton, g, depense.id, {
        titre: 'Taxi aéroport',
        montantCentimes: 1001,
        payeurId: a.id,
        participantIds: [b.id, c.id],
      });
      expect(res.body).toMatchObject({ id: depense.id });
      const modifiee = res.body as Depense;
      expect(modifiee).toMatchObject({
        id: depense.id,
        titre: 'Taxi aéroport',
        montantCentimes: 1001,
        date: '2027-04-02',
        payeur: { utilisateurId: a.id },
      });
      // Centime en trop au premier arrivé parmi les participants (b avant c).
      expect(
        Object.fromEntries(modifiee.participants.map((p) => [p.utilisateurId, p.partCentimes])),
      ).toEqual({
        [b.id]: 501,
        [c.id]: 500,
      });
      const soldes = (await lireSoldes(c.jeton, g)).body as ListeSoldes;
      expect(parUtilisateur(soldes)).toEqual({ [a.id]: 1001, [b.id]: -501, [c.id]: -500 });
    });

    it('laisse l’administrateur modifier et supprimer la dépense d’un autre', async () => {
      const { a, g, depense } = await scene();
      const res = await modifier(a.jeton, g, depense.id, {
        titre: 'Taxi',
        montantCentimes: 3000,
        payeurId: a.id,
        participantIds: [a.id],
        date: '2027-04-03',
      });
      expect(res.status).toBe(200);
      expect((res.body as Depense).date).toBe('2027-04-03');
      expect((await supprimer(a.jeton, g, depense.id)).status).toBe(204);
    });

    it('supprime la dépense et remet les soldes à zéro', async () => {
      const { a, b, c, g, depense } = await scene();
      expect((await supprimer(b.jeton, g, depense.id)).status).toBe(204);
      expect(await prisma.depense.count({ where: { groupeId: g } })).toBe(0);
      expect(await prisma.participation.count({ where: { depenseId: depense.id } })).toBe(0);
      const soldes = (await lireSoldes(a.jeton, g)).body as ListeSoldes;
      expect(parUtilisateur(soldes)).toEqual({ [a.id]: 0, [b.id]: 0, [c.id]: 0 });
      expect(code(await supprimer(b.jeton, g, depense.id))).toBe('DEPENSE_INTROUVABLE');
    });

    it('refuse un membre qui n’est ni l’auteur ni l’administrateur', async () => {
      const { c, g, depense } = await scene();
      const corps = { titre: 'X', montantCentimes: 1, payeurId: c.id, participantIds: [c.id] };
      const res = await modifier(c.jeton, g, depense.id, corps);
      expect(res.status).toBe(403);
      expect(code(res)).toBe('DEPENSE_NON_MODIFIABLE');
      expect(code(await supprimer(c.jeton, g, depense.id))).toBe('DEPENSE_NON_MODIFIABLE');
      const intacte = await prisma.depense.findUniqueOrThrow({ where: { id: depense.id } });
      expect(intacte.titre).toBe('Taxi');
    });

    it('refuse les non-membres, les dépenses d’un autre groupe et les entrées invalides', async () => {
      const { a, b, g, depense } = await scene();
      const etranger = await utilisateur();
      const autre = await groupe([etranger]);
      const corps = { titre: 'X', montantCentimes: 100, payeurId: b.id, participantIds: [b.id] };

      expect(code(await modifier(etranger.jeton, g, depense.id, corps))).toBe('ACCES_REFUSE');
      expect(code(await supprimer(etranger.jeton, g, depense.id))).toBe('ACCES_REFUSE');
      // L'administrateur d'un autre groupe n'atteint pas la dépense par son propre groupe.
      expect(code(await supprimer(etranger.jeton, autre, depense.id))).toBe('DEPENSE_INTROUVABLE');
      expect(code(await modifier(b.jeton, g, depense.id, { ...corps, montantCentimes: -5 }))).toBe(
        'ENTREE_INVALIDE',
      );
      expect(code(await modifier(b.jeton, g, depense.id, { ...corps, creeParId: a.id }))).toBe(
        'ENTREE_INVALIDE',
      );
      expect(
        code(await modifier(b.jeton, g, depense.id, { ...corps, participantIds: [etranger.id] })),
      ).toBe('HORS_GROUPE');
      expect(code(await supprimer(b.jeton, g, 'pas-un-uuid'))).toBe('ENTREE_INVALIDE');
      expect(
        (await request(app).delete(`/api/v1/groupes/${g}/depenses/${depense.id}`)).status,
      ).toBe(401);
      const putSansJeton = await request(app)
        .put(`/api/v1/groupes/${g}/depenses/${depense.id}`)
        .send(corps);
      expect(putSansJeton.status).toBe(401);
      expect(await prisma.depense.count({ where: { id: depense.id } })).toBe(1);
    });

    it('refuse de garder un participant parti du groupe', async () => {
      const { b, c, g, depense } = await scene();
      await prisma.membre.update({
        where: { groupeId_utilisateurId: { groupeId: g, utilisateurId: c.id } },
        data: { partiLe: new Date() },
      });
      const corps = {
        titre: 'Taxi',
        montantCentimes: 3000,
        payeurId: b.id,
        participantIds: [b.id, c.id],
      };
      expect(code(await modifier(b.jeton, g, depense.id, corps))).toBe('HORS_GROUPE');
      const sansC = await modifier(b.jeton, g, depense.id, { ...corps, participantIds: [b.id] });
      expect(sansC.status).toBe(200);
    });
  });
});
