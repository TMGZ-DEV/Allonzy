// Tests de la suppression du compte (T01.2) sur la base de test.
import { randomUUID } from 'node:crypto';

import type { Express } from 'express';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { PSEUDO_ANCIEN_MEMBRE } from '@allonzy/shared';

import { creerApplication } from '../application';
import { JetonsAcces } from '../auth/jetons';
import { type PrismaClient, RoleMembre } from '../base';
import type { CorpsErreur } from '../erreurs';
import { creerJournal } from '../journal';
import { preparerBaseDeTest, urlDeTest } from '../test/base-de-test';
import { routesProfil } from './routes';
import { ServiceProfil } from './service';

const url = urlDeTest();
const SECRET = 'secret-de-test-'.padEnd(48, 'x');
const code = (res: { body: unknown }) => (res.body as CorpsErreur).erreur.code;

describe.skipIf(!url)('suppression du compte (allonzy_test)', () => {
  let prisma: PrismaClient;
  let app: Express;
  const jetonsAcces = new JetonsAcces(SECRET);
  const prefixe = `sup-${randomUUID().slice(0, 8)}`;
  const ids: string[] = [];
  const groupeIds: string[] = [];
  const supprimes: { utilisateurId: string; groupeIds: string[] }[] = [];
  const photosEffacees: { groupeId: string; cle: string }[] = [];
  let compteur = 0;

  const monter = (essaisParIp: number) =>
    creerApplication(creerJournal({ LOG_LEVEL: 'silent' }), (api) => {
      const service = new ServiceProfil(prisma, {
        surCompteSupprime: (utilisateurId, groupes) => {
          supprimes.push({ utilisateurId, groupeIds: groupes });
        },
        effacerPhotoGalerie: (groupeId, cle) => {
          photosEffacees.push({ groupeId, cle });
          return Promise.resolve();
        },
      });
      api.use('/profil', routesProfil(service, jetonsAcces, essaisParIp));
    });

  beforeAll(() => {
    prisma = preparerBaseDeTest(url);
    app = monter(1000);
  }, 60_000);

  afterAll(async () => {
    await prisma.groupe.deleteMany({ where: { id: { in: groupeIds } } });
    await prisma.utilisateur.deleteMany({ where: { id: { in: ids } } });
    await prisma.$disconnect();
  });

  interface Compte {
    id: string;
    pseudo: string;
    jeton: string;
  }

  async function compte(): Promise<Compte> {
    compteur += 1;
    const pseudo = `${prefixe}-${String(compteur)}`;
    const u = await prisma.utilisateur.create({
      data: {
        email: `${pseudo}@exemple.test`,
        emailVerifieLe: new Date(),
        motDePasseHash: 'empreinte',
        pseudo,
        pseudoCle: pseudo.toLowerCase(),
        prenom: 'Léa',
        bio: 'Toujours partante.',
        photoCle: `profils/${pseudo}.jpg`,
        profilCreeLe: new Date(),
      },
      select: { id: true },
    });
    ids.push(u.id);
    return { id: u.id, pseudo, jeton: await jetonsAcces.signer(u.id) };
  }

  /** Groupe dont le premier membre est l'administrateur ; les suivants ont rejoint plus tard. */
  async function groupe(membres: { compte: Compte; rejointLe: string; partiLe?: string }[]) {
    const g = await prisma.groupe.create({
      data: {
        nom: 'Voyage test',
        paysCode: 'JP',
        devise: 'EUR',
        dateDebut: new Date('2027-04-01'),
        dateFin: new Date('2027-04-10'),
        membres: {
          create: membres.map((m, i) => ({
            utilisateurId: m.compte.id,
            role: i === 0 ? RoleMembre.ADMIN : RoleMembre.MEMBRE,
            rejointLe: new Date(m.rejointLe),
            partiLe: m.partiLe ? new Date(m.partiLe) : null,
          })),
        },
      },
      select: { id: true },
    });
    groupeIds.push(g.id);
    return g.id;
  }

  const supprimer = (jeton: string, application = app) =>
    request(application).delete('/api/v1/profil').set('Authorization', `Bearer ${jeton}`);

  const role = async (groupeId: string, utilisateurId: string) =>
    prisma.membre.findUniqueOrThrow({
      where: { groupeId_utilisateurId: { groupeId, utilisateurId } },
      select: { role: true, partiLe: true },
    });

  it('efface les données personnelles et ferme les sessions', async () => {
    const moi = await compte();
    await prisma.identiteExterne.create({
      data: { utilisateurId: moi.id, fournisseur: 'GOOGLE', sujet: `${prefixe}-sub` },
    });
    await prisma.jetonRafraichissement.create({
      data: {
        utilisateurId: moi.id,
        empreinte: randomUUID().replaceAll('-', '').padEnd(64, '0'),
        familleId: randomUUID(),
        expireLe: new Date(Date.now() + 3_600_000),
      },
    });
    await supprimer(moi.jeton).expect(204);

    const u = await prisma.utilisateur.findUniqueOrThrow({ where: { id: moi.id } });
    expect(u).toMatchObject({
      email: null,
      emailVerifieLe: null,
      motDePasseHash: null,
      prenom: null,
      bio: null,
      photoCle: null,
      pseudo: PSEUDO_ANCIEN_MEMBRE,
      pseudoCle: `~${moi.id.replaceAll('-', '')}`,
    });
    expect(u.supprimeLe).not.toBeNull();
    expect(u.sessionsDepuis).not.toBeNull();
    expect(await prisma.identiteExterne.count({ where: { utilisateurId: moi.id } })).toBe(0);
    expect(
      await prisma.jetonRafraichissement.count({
        where: { utilisateurId: moi.id, revoqueLe: null },
      }),
    ).toBe(0);
    // Le pseudo libéré peut être repris par un autre compte.
    expect(await prisma.utilisateur.count({ where: { pseudoCle: moi.pseudo.toLowerCase() } })).toBe(
      0,
    );
    expect(supprimes).toContainEqual({ utilisateurId: moi.id, groupeIds: [] });
    // Le compte n'existe plus pour l'API : une seconde suppression est refusée.
    expect(code(await supprimer(moi.jeton).expect(401))).toBe('SESSION_INVALIDE');
    expect(
      code(
        await request(app)
          .get('/api/v1/profil')
          .set('Authorization', `Bearer ${moi.jeton}`)
          .expect(401),
      ),
    ).toBe('SESSION_INVALIDE');
  });

  it('retire de tous les groupes ; dépenses et messages restent sous « Ancien membre »', async () => {
    const admin = await compte();
    const moi = await compte();
    const g = await groupe([
      { compte: admin, rejointLe: '2026-01-01' },
      { compte: moi, rejointLe: '2026-01-02' },
    ]);
    const depense = await prisma.depense.create({
      data: {
        groupeId: g,
        titre: 'Taxi',
        montantCentimes: 3000,
        devise: 'EUR',
        date: new Date('2027-04-02'),
        payeurId: moi.id,
        creeParId: moi.id,
        participations: {
          create: [
            { utilisateurId: moi.id, partCentimes: 1500 },
            { utilisateurId: admin.id, partCentimes: 1500 },
          ],
        },
      },
      select: { id: true },
    });
    await prisma.message.create({ data: { groupeId: g, auteurId: moi.id, contenu: 'Salut' } });
    const jour = new Date('2027-04-02');
    await prisma.disponibilite.createMany({
      data: [
        { groupeId: g, utilisateurId: moi.id, debut: jour, fin: jour },
        { groupeId: g, utilisateurId: admin.id, debut: jour, fin: jour },
      ],
    });
    await prisma.elementPersonnel.createMany({
      data: [
        { utilisateurId: moi.id, libelle: 'Passeport' },
        { utilisateurId: admin.id, libelle: 'Chargeur' },
      ],
    });

    await supprimer(moi.jeton).expect(204);

    // Liste personnelle (T06.4) : celle du compte supprimé est effacée, pas celle des autres.
    expect(await prisma.elementPersonnel.count({ where: { utilisateurId: moi.id } })).toBe(0);
    expect(await prisma.elementPersonnel.count({ where: { utilisateurId: admin.id } })).toBe(1);

    // Disponibilités (T09.1) : celles du compte supprimé sont effacées, pas celles des autres.
    expect(await prisma.disponibilite.count({ where: { groupeId: g } })).toBe(1);
    expect(await prisma.disponibilite.count({ where: { utilisateurId: moi.id } })).toBe(0);

    expect((await role(g, moi.id)).partiLe).not.toBeNull();
    expect((await role(g, admin.id)).role).toBe(RoleMembre.ADMIN);
    const lue = await prisma.depense.findUniqueOrThrow({
      where: { id: depense.id },
      select: { payeur: { select: { pseudo: true } }, participations: true },
    });
    expect(lue.payeur.pseudo).toBe(PSEUDO_ANCIEN_MEMBRE);
    expect(lue.participations).toHaveLength(2);
    const message = await prisma.message.findFirstOrThrow({
      where: { groupeId: g, auteurId: moi.id },
      select: { auteur: { select: { pseudo: true } } },
    });
    expect(message.auteur.pseudo).toBe(PSEUDO_ANCIEN_MEMBRE);
    expect(supprimes).toContainEqual({ utilisateurId: moi.id, groupeIds: [g] });
  });

  it('l’administrateur cède son rôle au membre actif le plus ancien', async () => {
    const moi = await compte();
    const parti = await compte();
    const ancien = await compte();
    const recent = await compte();
    const efface = await compte();
    const g = await groupe([
      { compte: moi, rejointLe: '2026-01-01' },
      { compte: parti, rejointLe: '2026-01-02', partiLe: '2026-01-03' },
      { compte: efface, rejointLe: '2026-01-02' },
      { compte: recent, rejointLe: '2026-01-05' },
      { compte: ancien, rejointLe: '2026-01-04' },
    ]);
    await prisma.utilisateur.update({ where: { id: efface.id }, data: { supprimeLe: new Date() } });

    await supprimer(moi.jeton).expect(204);

    expect(await role(g, ancien.id)).toMatchObject({ role: RoleMembre.ADMIN, partiLe: null });
    expect((await role(g, recent.id)).role).toBe(RoleMembre.MEMBRE);
    expect(await role(g, moi.id)).toMatchObject({ role: RoleMembre.MEMBRE });
    expect(
      await prisma.membre.count({ where: { groupeId: g, role: RoleMembre.ADMIN, partiLe: null } }),
    ).toBe(1);
  });

  it('supprime un groupe dont je suis le seul membre actif, garde les autres', async () => {
    const moi = await compte();
    const parti = await compte();
    const autre = await compte();
    const seul = await groupe([
      { compte: moi, rejointLe: '2026-01-01' },
      { compte: parti, rejointLe: '2026-01-02', partiLe: '2026-01-03' },
    ]);
    const partage = await groupe([
      { compte: autre, rejointLe: '2026-01-01' },
      { compte: moi, rejointLe: '2026-01-02' },
    ]);

    await supprimer(moi.jeton).expect(204);

    expect(await prisma.groupe.count({ where: { id: seul } })).toBe(0);
    expect(await prisma.groupe.count({ where: { id: partage } })).toBe(1);
    const appel = supprimes.find((s) => s.utilisateurId === moi.id);
    expect(appel?.groupeIds.sort()).toEqual([seul, partage].sort());
  });

  it('efface mes photos de galerie et celles d’un groupe supprimé, garde celles des autres (T07.1)', async () => {
    const moi = await compte();
    const autre = await compte();
    const seul = await groupe([{ compte: moi, rejointLe: '2026-01-01' }]);
    const partage = await groupe([
      { compte: autre, rejointLe: '2026-01-01' },
      { compte: moi, rejointLe: '2026-01-02' },
    ]);
    const photo = (groupeId: string, auteurId: string) => {
      const cle = `groupes/${groupeId}/${randomUUID()}.jpg`;
      return prisma.photo
        .create({ data: { groupeId, auteurId, cle, type: 'image/jpeg', taille: 10 } })
        .then(() => ({ groupeId, cle }));
    };
    const miennes = [await photo(seul, moi.id), await photo(partage, moi.id)];
    const sienne = await photo(partage, autre.id);
    // T07.8 : mes « j'aime » partent avec le compte, ceux des autres restent.
    const { id: photoId } = await prisma.photo.findUniqueOrThrow({ where: { cle: sienne.cle } });
    await prisma.like.createMany({
      data: [moi, autre].map((c) => ({ utilisateurId: c.id, photoId })),
    });

    await supprimer(moi.jeton).expect(204);

    expect(
      await prisma.like.findMany({ where: { photoId }, select: { utilisateurId: true } }),
    ).toEqual([{ utilisateurId: autre.id }]);

    expect(await prisma.photo.count({ where: { auteurId: moi.id } })).toBe(0);
    expect(await prisma.photo.count({ where: { cle: sienne.cle } })).toBe(1);
    expect(photosEffacees).toEqual(expect.arrayContaining(miennes));
    expect(photosEffacees).not.toContainEqual(sienne);
  });

  it('exige d’être connecté et refuse un corps ou des paramètres', async () => {
    expect(code(await request(app).delete('/api/v1/profil').expect(401))).toBe('NON_AUTHENTIFIE');
    const moi = await compte();
    const res = await supprimer(moi.jeton).query({ utilisateurId: randomUUID() });
    expect(res.status).toBe(400);
    expect(code(res)).toBe('ENTREE_INVALIDE');
    const u = await prisma.utilisateur.findUniqueOrThrow({ where: { id: moi.id } });
    expect(u.supprimeLe).toBeNull();
  });

  it('limite le nombre d’essais', async () => {
    const limitee = monter(1);
    const moi = await compte();
    await supprimer(moi.jeton, limitee).expect(204);
    expect(code(await supprimer(moi.jeton, limitee).expect(429))).toBe('TROP_DE_TENTATIVES');
  });
});
