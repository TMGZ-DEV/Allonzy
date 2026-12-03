// Tests du schéma sur une vraie base PostgreSQL séparée (allonzy_test).
// URL lue dans TEST_DATABASE_URL (environnement ou apps/api/.env) ; sans elle, ces tests sont sautés.
// Chaque test ne supprime que les lignes qu'il a créées.
import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseEnv } from 'node:util';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { creerClientPrisma, type PrismaClient, RoleMembre } from './base';

function urlDeTest(): string | undefined {
  if (process.env.TEST_DATABASE_URL) return process.env.TEST_DATABASE_URL;
  const fichier = join(import.meta.dirname, '..', '.env');
  if (existsSync(fichier)) return parseEnv(readFileSync(fichier, 'utf8')).TEST_DATABASE_URL;
  return undefined;
}

const url = urlDeTest();

describe.skipIf(!url)('schéma de la base (allonzy_test)', () => {
  let prisma: PrismaClient;
  const utilisateurs: string[] = [];
  const groupes: string[] = [];

  beforeAll(() => {
    // Garde-fou : jamais sur une autre base que celle de test.
    if (!url || !new URL(url).pathname.endsWith('_test')) {
      throw new Error('TEST_DATABASE_URL doit viser une base dont le nom finit par _test.');
    }
    const res = spawnSync('npx', ['prisma', 'migrate', 'deploy'], {
      cwd: join(import.meta.dirname, '..'),
      env: { ...process.env, DATABASE_URL: url },
      encoding: 'utf8',
    });
    if (res.status !== 0) throw new Error(`migrate deploy a échoué :\n${res.stderr}`);
    prisma = creerClientPrisma(url);
  }, 60_000);

  afterAll(async () => {
    // Le groupe d'abord : ses membres partent en cascade, puis les utilisateurs.
    await prisma.groupe.deleteMany({ where: { id: { in: groupes } } });
    await prisma.utilisateur.deleteMany({ where: { id: { in: utilisateurs } } });
    await prisma.$disconnect();
  });

  async function creerUtilisateur(): Promise<string> {
    const suffixe = randomUUID().slice(0, 8);
    const u = await prisma.utilisateur.create({
      data: {
        email: `test-${suffixe}@exemple.test`,
        pseudo: `T_${suffixe}`,
        pseudoCle: `t_${suffixe}`,
      },
    });
    utilisateurs.push(u.id);
    return u.id;
  }

  async function creerGroupe(
    donnees: { paysCode?: string; devise?: string; dateFin?: string } = {},
  ) {
    const g = await prisma.groupe.create({
      data: {
        nom: 'Groupe de test',
        paysCode: donnees.paysCode ?? 'JP',
        dateDebut: new Date('2027-04-10'),
        dateFin: new Date(donnees.dateFin ?? '2027-04-20'),
        devise: donnees.devise ?? 'JPY',
      },
    });
    groupes.push(g.id);
    return g.id;
  }

  it('enregistre un groupe avec son administrateur et relit les jours sans heure', async () => {
    const utilisateurId = await creerUtilisateur();
    const groupeId = await creerGroupe();
    await prisma.membre.create({ data: { groupeId, utilisateurId, role: RoleMembre.ADMIN } });

    const groupe = await prisma.groupe.findUniqueOrThrow({
      where: { id: groupeId },
      include: { membres: true },
    });
    expect(groupe.dateDebut.toISOString()).toBe('2027-04-10T00:00:00.000Z');
    expect(groupe.membres).toMatchObject([{ utilisateurId, role: 'ADMIN', partiLe: null }]);
  });

  it('refuse une devise, un code pays ou des dates invalides', async () => {
    await expect(creerGroupe({ devise: 'eur' })).rejects.toThrow(/Groupe_devise_iso4217/);
    await expect(creerGroupe({ paysCode: 'fr' })).rejects.toThrow(/Groupe_paysCode_iso3166/);
    await expect(creerGroupe({ dateFin: '2027-04-01' })).rejects.toThrow(/Groupe_dates_ordonnees/);
    // Voyage d'un seul jour : fin = début, accepté.
    await expect(creerGroupe({ dateFin: '2027-04-10' })).resolves.toBeTypeOf('string');
  });

  it('refuse un e-mail en majuscules et un pseudo déjà pris', async () => {
    await expect(
      prisma.utilisateur.create({
        data: { email: 'Majuscule@exemple.test', pseudo: 'x-maj', pseudoCle: 'x-maj' },
      }),
    ).rejects.toThrow(/Utilisateur_email_minuscules/);
    await expect(
      prisma.utilisateur.create({ data: { pseudo: 'Casse', pseudoCle: 'Casse' } }),
    ).rejects.toThrow(/Utilisateur_pseudoCle_minuscules/);

    const id = await creerUtilisateur();
    const { pseudoCle } = await prisma.utilisateur.findUniqueOrThrow({ where: { id } });
    await expect(
      prisma.utilisateur.create({ data: { pseudo: pseudoCle.toUpperCase(), pseudoCle } }),
    ).rejects.toMatchObject({ code: 'P2002' });

    // Compte supprimé (T01.2) : pseudo anonyme, clé unique libre « ~ » + id sans tirets.
    const anonyme = await prisma.utilisateur.update({
      where: { id },
      data: {
        email: null,
        pseudo: 'Ancien membre',
        pseudoCle: `~${id.replaceAll('-', '')}`,
        supprimeLe: new Date(),
      },
    });
    expect(anonyme.pseudoCle).toHaveLength(33);
  });

  it("transfère le rôle d'admin dans une transaction, refuse un départ avant l'arrivée et accepte un retour", async () => {
    const groupeId = await creerGroupe();
    const admin = await creerUtilisateur();
    const autre = await creerUtilisateur();
    const cle = (utilisateurId: string) => ({
      groupeId_utilisateurId: { groupeId, utilisateurId },
    });
    await prisma.membre.create({
      data: { groupeId, utilisateurId: admin, role: RoleMembre.ADMIN },
    });
    await prisma.membre.create({ data: { groupeId, utilisateurId: autre } });

    // L'index « un admin actif » n'est pas différable : démotion d'abord, promotion ensuite (T02.7).
    await prisma.$transaction([
      prisma.membre.update({ where: cle(admin), data: { role: RoleMembre.MEMBRE } }),
      prisma.membre.update({ where: cle(autre), data: { role: RoleMembre.ADMIN } }),
    ]);
    const roles = await prisma.membre.findMany({
      where: { groupeId },
      select: { utilisateurId: true, role: true },
    });
    expect(roles).toEqual(
      expect.arrayContaining([
        { utilisateurId: admin, role: 'MEMBRE' },
        { utilisateurId: autre, role: 'ADMIN' },
      ]),
    );

    await expect(
      prisma.membre.update({ where: cle(admin), data: { partiLe: new Date('2000-01-01') } }),
    ).rejects.toThrow(/Membre_depart_apres_arrivee/);

    // Départ puis retour : même ligne, `partiLe` remis à null.
    await prisma.membre.update({ where: cle(admin), data: { partiLe: new Date() } });
    const retour = await prisma.membre.update({
      where: cle(admin),
      data: { partiLe: null, rejointLe: new Date() },
    });
    expect(retour.partiLe).toBeNull();
  });

  it('garde un seul administrateur actif et une seule adhésion par personne', async () => {
    const groupeId = await creerGroupe();
    const admin = await creerUtilisateur();
    const autre = await creerUtilisateur();
    await prisma.membre.create({
      data: { groupeId, utilisateurId: admin, role: RoleMembre.ADMIN },
    });

    await expect(
      prisma.membre.create({ data: { groupeId, utilisateurId: autre, role: RoleMembre.ADMIN } }),
    ).rejects.toMatchObject({ code: 'P2002' });
    await expect(
      prisma.membre.create({ data: { groupeId, utilisateurId: admin } }),
    ).rejects.toMatchObject({
      code: 'P2002',
    });

    // Retrait logique de l'ancien admin : un nouvel admin devient possible.
    await prisma.membre.update({
      where: { groupeId_utilisateurId: { groupeId, utilisateurId: admin } },
      data: { partiLe: new Date() },
    });
    await prisma.membre.create({
      data: { groupeId, utilisateurId: autre, role: RoleMembre.ADMIN },
    });
    expect(await prisma.membre.count({ where: { groupeId, partiLe: null } })).toBe(1);
  });

  it('empêche de supprimer un utilisateur qui a des adhésions et supprime ses jetons avec lui', async () => {
    const utilisateurId = await creerUtilisateur();
    const groupeId = await creerGroupe();
    await prisma.membre.create({ data: { groupeId, utilisateurId } });
    await expect(prisma.utilisateur.delete({ where: { id: utilisateurId } })).rejects.toThrow();

    const seul = await creerUtilisateur();
    await expect(
      prisma.jetonRafraichissement.create({
        data: {
          utilisateurId: seul,
          empreinte: 'Z'.repeat(64),
          familleId: randomUUID(),
          expireLe: new Date(),
        },
      }),
    ).rejects.toThrow(/JetonRafraichissement_empreinte_sha256/);
    const empreinte = randomUUID().replaceAll('-', '').repeat(2);
    await prisma.jetonRafraichissement.create({
      data: {
        utilisateurId: seul,
        empreinte,
        familleId: randomUUID(),
        expireLe: new Date(Date.now() + 3_600_000),
      },
    });
    await prisma.utilisateur.delete({ where: { id: seul } });
    expect(await prisma.jetonRafraichissement.count({ where: { empreinte } })).toBe(0);
  });
});
