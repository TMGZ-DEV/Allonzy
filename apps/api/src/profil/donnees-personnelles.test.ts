// Tests des données personnelles (T15.7) : export, révocation Apple et photo à la suppression,
// page publique de la politique. Base de test pour l'export et la suppression.
import { randomUUID } from 'node:crypto';

import type { Express } from 'express';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  CHEMIN_CONFIDENTIALITE,
  type ExportDonnees,
  NOM_FICHIER_EXPORT,
  POLITIQUE_CONFIDENTIALITE,
} from '@allonzy/shared';

import { creerApplication } from '../application';
import type { IdentiteApple, RevocateurApple } from '../auth/apple';
import { JetonsAcces } from '../auth/jetons';
import { type PrismaClient, RoleMembre } from '../base';
import { type CorpsErreur, ErreurApi } from '../erreurs';
import { creerJournal } from '../journal';
import { preparerBaseDeTest, urlDeTest } from '../test/base-de-test';
import { pagesLegales } from './pages-legales';
import { revocationApple } from './revocation-apple';
import { routesProfil } from './routes';
import { type PreuveApple, ServiceProfil } from './service';

const url = urlDeTest();
const SECRET = 'secret-de-test-'.padEnd(48, 'x');
const code = (res: { body: unknown }) => (res.body as CorpsErreur).erreur.code;
const journal = creerJournal({ LOG_LEVEL: 'silent' });
const PREUVE: PreuveApple = { jetonIdentite: 'jeton.apple.frais', codeAutorisation: 'code-apple' };

describe('page publique de la politique de confidentialité', () => {
  const app = creerApplication(journal, undefined, { pages: pagesLegales() });

  it('sert le texte de la politique en HTML, sans connexion', async () => {
    const res = await request(app).get(CHEMIN_CONFIDENTIALITE).expect(200);
    expect(res.headers['content-type']).toMatch(/^text\/html/);
    expect(res.text).toContain('<h1>Politique de confidentialité</h1>');
    for (const { titre } of POLITIQUE_CONFIDENTIALITE.sections) {
      expect(res.text).toContain(`<h2>${titre.replace(/'/g, '&#39;')}</h2>`);
    }
    expect(res.text).toContain(POLITIQUE_CONFIDENTIALITE.misAJourLe);
  });
});

describe('revocationApple', () => {
  const revocateur = {} as RevocateurApple;
  const identite: IdentiteApple = { sujet: '001.abc', email: null, clientId: 'com.tmgz.allonzy' };

  it('révoque avec l’identité vérifiée et le code de la même connexion', async () => {
    const revoquerApple = vi.fn(() => Promise.resolve());
    const verifier = vi.fn(() => Promise.resolve(identite));
    await revocationApple({ verifier }, { revoquerApple }, revocateur)('u1', PREUVE);
    expect(verifier).toHaveBeenCalledWith(PREUVE.jetonIdentite);
    expect(revoquerApple).toHaveBeenCalledWith('u1', identite, PREUVE.codeAutorisation, revocateur);
  });

  it('refuse un jeton Apple invalide sans rien révoquer', async () => {
    const revoquerApple = vi.fn(() => Promise.resolve());
    const echec = revocationApple(
      { verifier: () => Promise.resolve(null) },
      { revoquerApple },
      revocateur,
    )('u1', PREUVE);
    await expect(echec).rejects.toMatchObject({ statut: 401, code: 'JETON_APPLE_INVALIDE' });
    expect(revoquerApple).not.toHaveBeenCalled();
  });
});

describe.skipIf(!url)('données personnelles (allonzy_test)', () => {
  let prisma: PrismaClient;
  let app: Express;
  const jetonsAcces = new JetonsAcces(SECRET);
  const prefixe = `rgpd-${randomUUID().slice(0, 8)}`;
  const ids: string[] = [];
  const groupeIds: string[] = [];
  let compteur = 0;
  const revoquerApple = vi.fn<(id: string, preuve: PreuveApple) => Promise<void>>();
  const effacerPhoto = vi.fn<(id: string, cle: string) => Promise<void>>();

  beforeAll(() => {
    prisma = preparerBaseDeTest(url);
    app = creerApplication(journal, (api) => {
      const service = new ServiceProfil(prisma, { revoquerApple, effacerPhoto });
      api.use('/profil', routesProfil(service, jetonsAcces, 1000));
    });
  }, 60_000);

  beforeEach(() => {
    revoquerApple.mockReset().mockResolvedValue(undefined);
    effacerPhoto.mockReset().mockResolvedValue(undefined);
  });

  afterAll(async () => {
    await prisma.groupe.deleteMany({ where: { id: { in: groupeIds } } });
    await prisma.utilisateur.deleteMany({ where: { id: { in: ids } } });
    await prisma.$disconnect();
  });

  async function compte(photoCle: string | null = null) {
    compteur += 1;
    const pseudo = `${prefixe}-${String(compteur)}`;
    const u = await prisma.utilisateur.create({
      data: {
        email: `${pseudo}@exemple.test`,
        motDePasseHash: 'empreinte-secrete',
        pseudo,
        pseudoCle: pseudo.toLowerCase(),
        prenom: 'Léa',
        bio: 'Toujours partante.',
        photoCle,
        profilCreeLe: new Date(),
      },
      select: { id: true },
    });
    ids.push(u.id);
    return { id: u.id, pseudo, jeton: await jetonsAcces.signer(u.id) };
  }

  const relierApple = (utilisateurId: string) =>
    prisma.identiteExterne.create({
      data: { utilisateurId, fournisseur: 'APPLE', sujet: `${prefixe}-${randomUUID()}` },
    });

  const supprimer = (jeton: string, corps?: object) => {
    const req = request(app).delete('/api/v1/profil').set('Authorization', `Bearer ${jeton}`);
    return corps ? req.send(corps) : req;
  };

  const supprime = async (id: string) =>
    (await prisma.utilisateur.findUniqueOrThrow({ where: { id } })).supprimeLe !== null;

  describe('GET /profil/export', () => {
    it('rend dans un fichier mon profil, mes groupes, mes dépenses et mes messages', async () => {
      const moi = await compte();
      const autre = await compte();
      await relierApple(moi.id);
      const g = await prisma.groupe.create({
        data: {
          nom: 'Japon',
          paysCode: 'JP',
          devise: 'EUR',
          dateDebut: new Date('2027-04-01'),
          dateFin: new Date('2027-04-10'),
          membres: {
            create: [
              { utilisateurId: autre.id, role: RoleMembre.ADMIN },
              { utilisateurId: moi.id, role: RoleMembre.MEMBRE },
            ],
          },
        },
        select: { id: true },
      });
      groupeIds.push(g.id);
      const depense = (payeurId: string, parts: [string, number][]) =>
        prisma.depense.create({
          data: {
            groupeId: g.id,
            titre: 'Taxi',
            montantCentimes: parts.reduce((s, [, p]) => s + p, 0),
            devise: 'EUR',
            date: new Date('2027-04-02'),
            payeurId,
            creeParId: payeurId,
            participations: {
              create: parts.map(([utilisateurId, partCentimes]) => ({
                utilisateurId,
                partCentimes,
              })),
            },
          },
          select: { id: true },
        });
      const payee = await depense(moi.id, [[autre.id, 1000]]);
      const partagee = await depense(autre.id, [
        [moi.id, 700],
        [autre.id, 300],
      ]);
      await depense(autre.id, [[autre.id, 500]]); // sans moi : absente de l'export
      await prisma.message.create({ data: { groupeId: g.id, auteurId: moi.id, contenu: 'Salut' } });
      await prisma.propositionActivite.create({
        data: { groupeId: g.id, auteurId: moi.id, titre: 'Onsen', lieu: 'Hakone' },
      });
      await prisma.propositionActivite.create({
        data: { groupeId: g.id, auteurId: autre.id, titre: 'Karaoké' },
      });
      await prisma.activiteCalendrier.create({
        data: {
          groupeId: g.id,
          auteurId: moi.id,
          titre: 'Musée',
          date: new Date('2027-04-03'),
          heure: '14:30',
        },
      });
      await prisma.disponibilite.create({
        data: {
          groupeId: g.id,
          utilisateurId: moi.id,
          debut: new Date('2027-04-01'),
          fin: new Date('2027-04-05'),
        },
      });
      await prisma.disponibilite.create({
        data: {
          groupeId: g.id,
          utilisateurId: autre.id,
          debut: new Date('2027-04-02'),
          fin: new Date('2027-04-02'),
        },
      });
      await prisma.activiteCalendrier.create({
        data: {
          groupeId: g.id,
          auteurId: autre.id,
          titre: 'Bar',
          date: new Date('2027-04-03'),
          heure: '21:00',
        },
      });
      const photo = await prisma.photo.create({
        data: {
          groupeId: g.id,
          auteurId: moi.id,
          cle: `groupes/${g.id}/${randomUUID()}.jpg`,
          type: 'image/jpeg',
          taille: 10,
        },
      });
      await prisma.photo.create({
        data: {
          groupeId: g.id,
          auteurId: autre.id,
          cle: `groupes/${g.id}/${randomUUID()}.jpg`,
          type: 'image/jpeg',
          taille: 10,
        },
      });
      const like = await prisma.like.create({ data: { utilisateurId: moi.id, photoId: photo.id } });
      await prisma.like.create({ data: { utilisateurId: autre.id, photoId: photo.id } });
      const sondage = await prisma.message.create({
        data: {
          groupeId: g.id,
          auteurId: autre.id,
          contenu: 'Resto ?',
          optionsSondage: {
            create: [
              { libelle: 'Pizza', position: 0 },
              { libelle: 'Sushi', position: 1 },
            ],
          },
        },
        select: {
          id: true,
          optionsSondage: { select: { id: true }, orderBy: { position: 'asc' } },
        },
      });
      await prisma.voteSondage.create({
        data: {
          messageId: sondage.id,
          utilisateurId: moi.id,
          optionId: sondage.optionsSondage[1]?.id ?? '',
        },
      });

      const recu = await prisma.remboursement.create({
        data: { groupeId: g.id, deId: autre.id, aId: moi.id, montantCentimes: 300, devise: 'JPY' },
      });

      const element = await prisma.elementPersonnel.create({
        data: { utilisateurId: moi.id, libelle: 'Adaptateur', fait: true },
      });
      await prisma.elementPersonnel.create({
        data: { utilisateurId: autre.id, libelle: 'Pas à moi' },
      });

      const res = await request(app)
        .get('/api/v1/profil/export')
        .set('Authorization', `Bearer ${moi.jeton}`)
        .expect(200);

      expect(res.headers['content-disposition']).toBe(`attachment; filename=${NOM_FICHIER_EXPORT}`);
      expect(res.headers['cache-control']).toBe('no-store');
      expect(res.text).not.toContain('empreinte-secrete');
      const donnees = res.body as ExportDonnees;
      expect(donnees.compte).toMatchObject({
        id: moi.id,
        email: `${moi.pseudo}@exemple.test`,
        pseudo: moi.pseudo,
        prenom: 'Léa',
        bio: 'Toujours partante.',
        connexions: [{ fournisseur: 'APPLE' }],
      });
      expect(donnees.groupes).toEqual([
        expect.objectContaining({
          id: g.id,
          nom: 'Japon',
          dateDebut: '2027-04-01',
          role: 'MEMBRE',
          partiLe: null,
        }),
      ]);
      expect(donnees.depenses.map((d) => [d.id, d.payeeParMoi, d.maPartCentimes])).toEqual(
        expect.arrayContaining([
          [payee.id, true, null],
          [partagee.id, false, 700],
        ]),
      );
      expect(donnees.depenses).toHaveLength(2);
      expect(donnees.messages).toEqual([expect.objectContaining({ contenu: 'Salut' })]);
      expect(donnees.propositions).toEqual([
        expect.objectContaining({
          groupeId: g.id,
          titre: 'Onsen',
          lieu: 'Hakone',
          description: null,
        }),
      ]);
      expect(donnees.activites).toEqual([
        expect.objectContaining({
          groupeId: g.id,
          titre: 'Musée',
          date: '2027-04-03',
          heure: '14:30',
          lieu: null,
        }),
      ]);
      expect(donnees.disponibilites).toEqual([
        expect.objectContaining({ groupeId: g.id, debut: '2027-04-01', fin: '2027-04-05' }),
      ]);
      expect(donnees.remboursements).toEqual([
        {
          id: recu.id,
          groupeId: g.id,
          montantCentimes: 300,
          devise: 'JPY',
          faitParMoi: false,
          creeLe: recu.creeLe.toISOString(),
        },
      ]);
      expect(donnees.photos).toEqual([
        { id: photo.id, groupeId: g.id, creeLe: photo.creeLe.toISOString() },
      ]);
      expect(donnees.photosAimees).toEqual([
        { photoId: photo.id, groupeId: g.id, creeLe: like.creeLe.toISOString() },
      ]);
      expect(donnees.listePersonnelle).toEqual([
        { id: element.id, libelle: 'Adaptateur', fait: true, creeLe: element.creeLe.toISOString() },
      ]);
      expect(
        donnees.votes.map(({ modifieLe, ...v }) => ({ ...v, date: typeof modifieLe })),
      ).toEqual([{ messageId: sondage.id, groupeId: g.id, option: 'Sushi', date: 'string' }]);
    });

    it('exige d’être connecté, refuse les paramètres et un compte supprimé', async () => {
      expect(code(await request(app).get('/api/v1/profil/export').expect(401))).toBe(
        'NON_AUTHENTIFIE',
      );
      const moi = await compte();
      const lire = () =>
        request(app).get('/api/v1/profil/export').set('Authorization', `Bearer ${moi.jeton}`);
      expect(code(await lire().query({ utilisateurId: randomUUID() }).expect(400))).toBe(
        'ENTREE_INVALIDE',
      );
      await supprimer(moi.jeton).expect(204);
      expect((await lire()).status).toBe(401);
    });
  });

  describe('DELETE /profil (révocation Apple et photo)', () => {
    it('un compte Apple doit confirmer avec Apple ; l’accès est révoqué avant la suppression', async () => {
      const moi = await compte();
      await relierApple(moi.id);

      expect(code(await supprimer(moi.jeton).expect(409))).toBe('REVOCATION_APPLE_REQUISE');
      expect(await supprime(moi.id)).toBe(false);

      await supprimer(moi.jeton, { apple: PREUVE }).expect(204);
      expect(revoquerApple).toHaveBeenCalledWith(moi.id, PREUVE);
      expect(await supprime(moi.id)).toBe(true);
    });

    it('une révocation refusée par Apple laisse le compte intact', async () => {
      const moi = await compte();
      await relierApple(moi.id);
      revoquerApple.mockRejectedValue(new ErreurApi(401, 'CODE_APPLE_INVALIDE', 'Reconnecte-toi.'));
      expect(code(await supprimer(moi.jeton, { apple: PREUVE }).expect(401))).toBe(
        'CODE_APPLE_INVALIDE',
      );
      expect(await supprime(moi.id)).toBe(false);
    });

    it('sans connexion Apple possible (Android), le compte est supprimé et délié', async () => {
      const moi = await compte();
      await relierApple(moi.id);
      await supprimer(moi.jeton, { sansRevocationApple: true }).expect(204);
      expect(revoquerApple).not.toHaveBeenCalled();
      expect(await prisma.identiteExterne.count({ where: { utilisateurId: moi.id } })).toBe(0);
    });

    it('un compte sans Apple ne révoque rien, même avec une preuve', async () => {
      const moi = await compte();
      await supprimer(moi.jeton, { apple: PREUVE }).expect(204);
      expect(revoquerApple).not.toHaveBeenCalled();
    });

    it('refuse un corps invalide', async () => {
      const moi = await compte();
      for (const corps of [
        { inconnu: true },
        { apple: { jetonIdentite: 'x' } },
        { apple: PREUVE, sansRevocationApple: true },
        { sansRevocationApple: false },
      ]) {
        expect(code(await supprimer(moi.jeton, corps).expect(400))).toBe('ENTREE_INVALIDE');
      }
      expect(await supprime(moi.id)).toBe(false);
    });

    it('efface la photo de profil après la suppression ; un échec ne bloque pas', async () => {
      const cle = `profils/${randomUUID()}/${randomUUID()}.jpg`;
      const moi = await compte(cle);
      effacerPhoto.mockRejectedValue(new Error('Garage injoignable'));
      await supprimer(moi.jeton).expect(204);
      expect(effacerPhoto).toHaveBeenCalledWith(moi.id, cle);
      expect(await supprime(moi.id)).toBe(true);

      const sansPhoto = await compte();
      await supprimer(sansPhoto.jeton).expect(204);
      expect(effacerPhoto).toHaveBeenCalledTimes(1);
    });
  });
});
