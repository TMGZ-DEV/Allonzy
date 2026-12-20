// Tests de l'authentification sur la base de test (voir test/base-de-test.ts).
import { randomUUID } from 'node:crypto';
import { Writable } from 'node:stream';

import type { Express } from 'express';
import { SignJWT } from 'jose';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import type { JetonsSession, UtilisateurConnecte } from '@allonzy/shared';

import { creerApplication } from '../application';
import type { PrismaClient } from '../base';
import type { CorpsErreur } from '../erreurs';
import { creerJournal } from '../journal';
import { preparerBaseDeTest, urlDeTest } from '../test/base-de-test';
import { JetonsAcces } from './jetons';
import { LIMITES_PAR_DEFAUT, type LimitesAuth, routesAuth } from './routes';
import { ServiceAuth } from './service';

const url = urlDeTest();
const SECRET = 'secret-de-test-'.padEnd(48, 'x');
const MOT_DE_PASSE = 'motdepasse-solide';

const erreur = (res: { body: unknown }) => (res.body as CorpsErreur).erreur;
const jetonsDe = (res: { body: unknown }) => res.body as JetonsSession;
const moiDe = (res: { body: unknown }) => res.body as UtilisateurConnecte;

describe.skipIf(!url)('authentification (allonzy_test)', () => {
  let prisma: PrismaClient;
  const prefixe = `auth-${randomUUID().slice(0, 8)}`;
  let compteur = 0;

  beforeAll(() => {
    prisma = preparerBaseDeTest(url);
  }, 60_000);

  afterAll(async () => {
    await prisma.utilisateur.deleteMany({ where: { email: { startsWith: prefixe } } });
    await prisma.$disconnect();
  });

  function app(limites: Partial<LimitesAuth> = {}, lignes?: string[]): Express {
    const jetonsAcces = new JetonsAcces(SECRET);
    const service = new ServiceAuth({ prisma, jetonsAcces, coutBcrypt: 4 });
    const destination = new Writable({
      write(chunk: Buffer, _enc, cb) {
        lignes?.push(chunk.toString());
        cb();
      },
    });
    const journal = creerJournal({ LOG_LEVEL: lignes ? 'trace' : 'silent' }, destination);
    return creerApplication(journal, (api) => {
      api.use('/auth', routesAuth(service, jetonsAcces, { ...LIMITES_PAR_DEFAUT, ...limites }));
    });
  }

  function nouvelEmail(): string {
    compteur += 1;
    return `${prefixe}-${String(compteur)}@exemple.test`;
  }

  async function compteConnecte(a: Express) {
    const email = nouvelEmail();
    await request(a)
      .post('/api/v1/auth/inscription')
      .send({ email, motDePasse: MOT_DE_PASSE })
      .expect(202);
    const res = await request(a)
      .post('/api/v1/auth/connexion')
      .send({ email, motDePasse: MOT_DE_PASSE })
      .expect(200);
    return { email, jetons: jetonsDe(res) };
  }

  describe('inscription', () => {
    it('crée le compte avec un mot de passe haché par bcrypt (coût 12 par défaut)', async () => {
      const a = app();
      const email = nouvelEmail();
      const res = await request(a)
        .post('/api/v1/auth/inscription')
        .send({ email: `  ${email.toUpperCase()} `, motDePasse: MOT_DE_PASSE })
        .expect(202);
      expect(Object.keys(res.body as object)).toEqual(['message']);
      const u = await prisma.utilisateur.findUniqueOrThrow({ where: { email } });
      expect(u.motDePasseHash).toMatch(/^\$2[aby]\$/);
      expect(u.motDePasseHash).not.toContain(MOT_DE_PASSE);
      expect(u.pseudo).toMatch(/^voyageur_[0-9a-f]{10}$/);
    });

    it('répond pareil pour un e-mail déjà pris, sans toucher au compte existant', async () => {
      const a = app();
      const email = nouvelEmail();
      const premiere = await request(a)
        .post('/api/v1/auth/inscription')
        .send({ email, motDePasse: MOT_DE_PASSE });
      const avant = await prisma.utilisateur.findUniqueOrThrow({ where: { email } });
      const seconde = await request(a)
        .post('/api/v1/auth/inscription')
        .send({ email, motDePasse: 'autre-mot-de-passe' });
      expect(seconde.status).toBe(premiere.status);
      expect(seconde.body).toEqual(premiere.body);
      const apres = await prisma.utilisateur.findUniqueOrThrow({ where: { email } });
      expect(apres.motDePasseHash).toBe(avant.motDePasseHash);
    });

    it.each([
      ['un mot de passe trop court', { email: 'a@exemple.test', motDePasse: 'court' }],
      [
        'un mot de passe de plus de 72 octets',
        { email: 'a@exemple.test', motDePasse: 'é'.repeat(37) },
      ],
      ['un e-mail invalide', { email: 'pas-un-email', motDePasse: MOT_DE_PASSE }],
      ['un champ inattendu', { email: 'a@exemple.test', motDePasse: MOT_DE_PASSE, role: 'ADMIN' }],
    ])('refuse %s (400)', async (_cas, corps) => {
      const res = await request(app()).post('/api/v1/auth/inscription').send(corps).expect(400);
      expect(erreur(res).code).toBe('ENTREE_INVALIDE');
    });

    it('limite les inscriptions par IP', async () => {
      const a = app({ inscriptionParIp: 2 });
      for (let i = 0; i < 2; i++) {
        await request(a)
          .post('/api/v1/auth/inscription')
          .send({ email: nouvelEmail(), motDePasse: MOT_DE_PASSE })
          .expect(202);
      }
      const res = await request(a)
        .post('/api/v1/auth/inscription')
        .send({ email: nouvelEmail(), motDePasse: MOT_DE_PASSE })
        .expect(429);
      expect(erreur(res).code).toBe('TROP_DE_TENTATIVES');
    });
  });

  describe('connexion', () => {
    it('renvoie un jeton d’accès court et un jeton de rafraîchissement stocké haché', async () => {
      const a = app();
      const { email, jetons } = await compteConnecte(a);
      expect(jetons).toMatchObject({ expireDans: 900 });
      const moi = await request(a)
        .get('/api/v1/auth/moi')
        .set('Authorization', `Bearer ${jetons.jetonAcces}`)
        .expect(200);
      expect(moiDe(moi).email).toBe(email);
      expect(Object.keys(moiDe(moi)).sort()).toEqual([
        'bio',
        'centresInteret',
        'conditionsAcceptees',
        'email',
        'id',
        'paysVisites',
        'prenom',
        'profilCree',
        'pseudo',
        'voyages',
      ]);
      const stocke = await prisma.jetonRafraichissement.findMany({
        where: { utilisateurId: moiDe(moi).id },
      });
      expect(stocke).toHaveLength(1);
      expect(stocke[0]?.empreinte).not.toBe(jetons.jetonRafraichissement);
    });

    it('donne la même erreur pour un mauvais mot de passe et un e-mail inconnu', async () => {
      const a = app();
      const { email } = await compteConnecte(a);
      const mauvais = await request(a)
        .post('/api/v1/auth/connexion')
        .send({ email, motDePasse: 'pas-le-bon-mot' })
        .expect(401);
      const inconnu = await request(a)
        .post('/api/v1/auth/connexion')
        .send({ email: nouvelEmail(), motDePasse: 'pas-le-bon-mot' })
        .expect(401);
      expect(erreur(mauvais).code).toBe('IDENTIFIANTS_INVALIDES');
      expect(erreur(inconnu).code).toBe(erreur(mauvais).code);
      expect(erreur(inconnu).message).toBe(erreur(mauvais).message);
    });

    it('bloque un compte après 5 échecs, même avec le bon mot de passe ensuite', async () => {
      const a = app();
      const { email } = await compteConnecte(a);
      for (let i = 0; i < 5; i++) {
        await request(a)
          .post('/api/v1/auth/connexion')
          .send({ email, motDePasse: 'pas-le-bon-mot' })
          .expect(401);
      }
      const res = await request(a)
        .post('/api/v1/auth/connexion')
        .send({ email: email.toUpperCase(), motDePasse: MOT_DE_PASSE })
        .expect(429);
      expect(erreur(res).code).toBe('TROP_DE_TENTATIVES');
    });

    it('limite les connexions par IP', async () => {
      const a = app({ connexionParIp: 2 });
      for (let i = 0; i < 2; i++) {
        await request(a)
          .post('/api/v1/auth/connexion')
          .send({ email: nouvelEmail(), motDePasse: MOT_DE_PASSE })
          .expect(401);
      }
      await request(a)
        .post('/api/v1/auth/connexion')
        .send({ email: nouvelEmail(), motDePasse: MOT_DE_PASSE })
        .expect(429);
    });

    it('refuse un compte supprimé', async () => {
      const a = app();
      const { email } = await compteConnecte(a);
      await prisma.utilisateur.update({ where: { email }, data: { supprimeLe: new Date() } });
      await request(a)
        .post('/api/v1/auth/connexion')
        .send({ email, motDePasse: MOT_DE_PASSE })
        .expect(401);
    });
  });

  describe('jeton d’accès', () => {
    it('est exigé par les routes protégées', async () => {
      const res = await request(app()).get('/api/v1/auth/moi').expect(401);
      expect(erreur(res).code).toBe('NON_AUTHENTIFIE');
    });

    it('refuse un jeton « alg: none », signé avec un autre secret ou expiré', async () => {
      const a = app();
      const { jetons } = await compteConnecte(a);
      const [, charge] = jetons.jetonAcces.split('.');
      const entete = Buffer.from(JSON.stringify({ alg: 'none', typ: 'JWT' })).toString('base64url');
      const sansSignature = `${entete}.${charge ?? ''}.`;
      const autreSecret = await new JetonsAcces('autre-secret-'.padEnd(48, 'y')).signer(
        randomUUID(),
      );
      const expire = await new SignJWT({})
        .setProtectedHeader({ alg: 'HS256' })
        .setSubject(randomUUID())
        .setIssuer('allonzy-api')
        .setAudience('allonzy-mobile')
        .setExpirationTime(Math.floor(Date.now() / 1000) - 60)
        .sign(new TextEncoder().encode(SECRET));
      for (const jeton of [sansSignature, autreSecret, expire, 'nimporte-quoi']) {
        await request(a)
          .get('/api/v1/auth/moi')
          .set('Authorization', `Bearer ${jeton}`)
          .expect(401);
      }
    });
  });

  describe('rafraîchissement et déconnexion', () => {
    it('fait tourner le jeton : l’ancien est révoqué, le nouveau fonctionne', async () => {
      const a = app();
      const { jetons } = await compteConnecte(a);
      const res = await request(a)
        .post('/api/v1/auth/rafraichir')
        .send({ jetonRafraichissement: jetons.jetonRafraichissement })
        .expect(200);
      expect(jetonsDe(res).jetonRafraichissement).not.toBe(jetons.jetonRafraichissement);
      await request(a)
        .get('/api/v1/auth/moi')
        .set('Authorization', `Bearer ${jetonsDe(res).jetonAcces}`)
        .expect(200);
      await request(a)
        .post('/api/v1/auth/rafraichir')
        .send({ jetonRafraichissement: jetonsDe(res).jetonRafraichissement })
        .expect(200);
    });

    it('révoque toute la famille si un ancien jeton est réutilisé', async () => {
      const a = app();
      const { jetons } = await compteConnecte(a);
      const nouveau = await request(a)
        .post('/api/v1/auth/rafraichir')
        .send({ jetonRafraichissement: jetons.jetonRafraichissement })
        .expect(200);
      const vol = await request(a)
        .post('/api/v1/auth/rafraichir')
        .send({ jetonRafraichissement: jetons.jetonRafraichissement })
        .expect(401);
      expect(erreur(vol).code).toBe('SESSION_INVALIDE');
      await request(a)
        .post('/api/v1/auth/rafraichir')
        .send({ jetonRafraichissement: jetonsDe(nouveau).jetonRafraichissement })
        .expect(401);
    });

    it('refuse un jeton inconnu ou expiré', async () => {
      const a = app();
      await request(a)
        .post('/api/v1/auth/rafraichir')
        .send({ jetonRafraichissement: 'inconnu' })
        .expect(401);
      const { jetons } = await compteConnecte(a);
      const moi = await request(a)
        .get('/api/v1/auth/moi')
        .set('Authorization', `Bearer ${jetons.jetonAcces}`);
      await prisma.jetonRafraichissement.updateMany({
        where: { utilisateurId: moiDe(moi).id },
        data: { expireLe: new Date(Date.now() - 1000) },
      });
      await request(a)
        .post('/api/v1/auth/rafraichir')
        .send({ jetonRafraichissement: jetons.jetonRafraichissement })
        .expect(401);
    });

    it('déconnexion : révoque le jeton côté serveur', async () => {
      const a = app();
      const { jetons } = await compteConnecte(a);
      await request(a)
        .post('/api/v1/auth/deconnexion')
        .send({ jetonRafraichissement: jetons.jetonRafraichissement })
        .expect(204);
      await request(a)
        .post('/api/v1/auth/rafraichir')
        .send({ jetonRafraichissement: jetons.jetonRafraichissement })
        .expect(401);
      // Jeton inconnu : même réponse, rien n'est révélé.
      await request(a)
        .post('/api/v1/auth/deconnexion')
        .send({ jetonRafraichissement: 'inconnu' })
        .expect(204);
    });

    it('déconnexion : retire le téléphone du compte, et de lui seul (T11.0)', async () => {
      const a = app();
      const moi = await compteConnecte(a);
      const autre = await compteConnecte(a);
      const idDe = async ({ email }: { email: string }) =>
        (await prisma.utilisateur.findUniqueOrThrow({ where: { email } })).id;
      const [idMoi, idAutre] = await Promise.all([idDe(moi), idDe(autre)]);
      const jetonMoi = `ExpoPushToken[${prefixe}-moi]`;
      const jetonAutre = `ExpoPushToken[${prefixe}-autre]`;
      await prisma.appareilNotification.createMany({
        data: [
          { jeton: jetonMoi, utilisateurId: idMoi },
          { jeton: jetonAutre, utilisateurId: idAutre },
        ],
      });
      // Le jeton d'un autre compte n'est pas retiré, même si on le donne.
      await request(a)
        .post('/api/v1/auth/deconnexion')
        .send({
          jetonRafraichissement: moi.jetons.jetonRafraichissement,
          jetonAppareil: jetonAutre,
        })
        .expect(204);
      expect(await prisma.appareilNotification.count({ where: { jeton: jetonAutre } })).toBe(1);
      const deNouveau = (
        await request(a)
          .post('/api/v1/auth/connexion')
          .send({ email: moi.email, motDePasse: MOT_DE_PASSE })
          .expect(200)
      ).body as { jetonRafraichissement: string };
      await request(a)
        .post('/api/v1/auth/deconnexion')
        .send({ jetonRafraichissement: deNouveau.jetonRafraichissement, jetonAppareil: jetonMoi })
        .expect(204);
      expect(await prisma.appareilNotification.count({ where: { jeton: jetonMoi } })).toBe(0);
      // Session déjà révoquée : un vieux jeton de session ne désinscrit pas le téléphone.
      await prisma.appareilNotification.create({ data: { jeton: jetonMoi, utilisateurId: idMoi } });
      await request(a)
        .post('/api/v1/auth/deconnexion')
        .send({ jetonRafraichissement: deNouveau.jetonRafraichissement, jetonAppareil: jetonMoi })
        .expect(204);
      expect(await prisma.appareilNotification.count({ where: { jeton: jetonMoi } })).toBe(1);
      await request(a)
        .post('/api/v1/auth/deconnexion')
        .send({ jetonRafraichissement: 'x', jetonAppareil: 'pas-un-jeton' })
        .expect(400);
    });

    it('refuse un corps invalide (400)', async () => {
      await request(app()).post('/api/v1/auth/rafraichir').send({}).expect(400);
    });
  });

  describe('données sensibles', () => {
    it('ni mot de passe ni jeton dans les logs, ni empreinte dans les réponses', async () => {
      const lignes: string[] = [];
      const a = app({}, lignes);
      const { email, jetons } = await compteConnecte(a);
      const moi = await request(a)
        .get('/api/v1/auth/moi')
        .set('Authorization', `Bearer ${jetons.jetonAcces}`)
        .expect(200);
      expect(Object.keys(moi.body as object).sort()).toEqual([
        'bio',
        'centresInteret',
        'conditionsAcceptees',
        'email',
        'id',
        'paysVisites',
        'prenom',
        'profilCree',
        'pseudo',
        'voyages',
      ]);
      const renouvele = await request(a)
        .post('/api/v1/auth/rafraichir')
        .send({ jetonRafraichissement: jetons.jetonRafraichissement })
        .expect(200);
      await request(a)
        .post('/api/v1/auth/connexion')
        .send({ email, motDePasse: 'mauvais-mot-de-passe' })
        .expect(401);

      const journal = lignes.join('');
      expect(journal).toContain('/api/v1/auth/connexion');
      for (const secret of [
        MOT_DE_PASSE,
        'mauvais-mot-de-passe',
        jetons.jetonAcces,
        jetons.jetonRafraichissement,
        jetonsDe(renouvele).jetonRafraichissement,
      ]) {
        expect(journal).not.toContain(secret);
      }
      const { motDePasseHash } = await prisma.utilisateur.findUniqueOrThrow({
        where: { email },
        select: { motDePasseHash: true },
      });
      expect(JSON.stringify([moi.body, renouvele.body])).not.toContain(motDePasseHash);
      expect(JSON.stringify(moi.body)).not.toMatch(/\$2[aby]\$/);
    });
  });
});
