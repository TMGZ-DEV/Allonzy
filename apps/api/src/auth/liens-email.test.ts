// Mot de passe oublié et vérification de l'adresse (T15.6, #127), sur la base de test.
import { randomUUID } from 'node:crypto';

import type { Express } from 'express';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import type { JetonsSession } from '@allonzy/shared';

import { creerApplication } from '../application';
import type { PrismaClient } from '../base';
import { ExpediteurCapture } from '../emails/expediteur';
import type { CorpsErreur } from '../erreurs';
import { creerJournal } from '../journal';
import { preparerBaseDeTest, urlDeTest } from '../test/base-de-test';
import { empreinte, JetonsAcces } from './jetons';
import { controleSession, ServiceLiensEmail } from './liens-email';
import { pagesCompte } from './pages';
import { LIMITES_PAR_DEFAUT, type LimitesAuth, routesAuth } from './routes';
import { ServiceAuth } from './service';

const url = urlDeTest();
const SECRET = 'secret-de-test-'.padEnd(48, 'x');
const ANCIEN = 'ancien-mot-de-passe';
const NOUVEAU = 'nouveau-mot-de-passe';
const URL_LIENS = 'https://allonzy.exemple';

const erreur = (res: { body: unknown }) => (res.body as CorpsErreur).erreur;
const jetonsDe = (res: { body: unknown }) => res.body as JetonsSession;
const attendre = (ms: number) => new Promise((ok) => setTimeout(ok, ms));

describe.skipIf(!url)('liens envoyés par e-mail (allonzy_test)', () => {
  let prisma: PrismaClient;
  const prefixe = `liens-${randomUUID().slice(0, 8)}`;
  let compteur = 0;

  beforeAll(() => {
    prisma = preparerBaseDeTest(url);
  }, 60_000);

  afterAll(async () => {
    await prisma.utilisateur.deleteMany({ where: { email: { startsWith: prefixe } } });
    await prisma.$disconnect();
  });

  function monter(limites: Partial<LimitesAuth> = {}, avecLiens = true) {
    const jetonsAcces = new JetonsAcces(SECRET, controleSession(prisma));
    const capture = new ExpediteurCapture();
    const sessionsFermees: string[] = [];
    const journal = creerJournal({ LOG_LEVEL: 'silent' });
    const liens = avecLiens
      ? new ServiceLiensEmail({
          prisma,
          expediteur: capture,
          urlLiens: URL_LIENS,
          logger: journal,
          coutBcrypt: 4,
          surSessionsFermees: (id) => sessionsFermees.push(id),
        })
      : undefined;
    const service = new ServiceAuth({ prisma, jetonsAcces, coutBcrypt: 4, liensEmail: liens });
    const toutes = { ...LIMITES_PAR_DEFAUT, ...limites };
    const app: Express = creerApplication(
      journal,
      (api) => {
        api.use('/auth', routesAuth(service, jetonsAcces, toutes, undefined, undefined, liens));
      },
      liens ? { pages: pagesCompte(liens, toutes.liensParIp) } : {},
    );
    return { app, capture, liens, sessionsFermees };
  }

  function nouvelEmail(): string {
    compteur += 1;
    return `${prefixe}-${String(compteur)}@exemple.test`;
  }

  /** Jeton du dernier e-mail capturé pour cette adresse. */
  function jetonRecu(capture: ExpediteurCapture, email: string): string {
    const recu = capture.envoyes.filter((e) => e.a === email).at(-1);
    const jeton = /jeton=([A-Za-z0-9_-]{43})/.exec(recu?.texte ?? '')?.[1];
    if (!jeton) throw new Error('aucun lien reçu');
    return jeton;
  }

  async function compte(m: ReturnType<typeof monter>) {
    const email = nouvelEmail();
    await request(m.app)
      .post('/api/v1/auth/inscription')
      .send({ email, motDePasse: ANCIEN })
      .expect(202);
    const connexion = await request(m.app)
      .post('/api/v1/auth/connexion')
      .send({ email, motDePasse: ANCIEN })
      .expect(200);
    await m.liens?.attendreEnvois();
    return { email, jetons: jetonsDe(connexion) };
  }

  async function demander(m: ReturnType<typeof monter>, email: string): Promise<string> {
    await request(m.app).post('/api/v1/auth/mot-de-passe-oublie').send({ email }).expect(202);
    await m.liens?.attendreEnvois();
    return jetonRecu(m.capture, email);
  }

  describe('mot de passe oublié', () => {
    it('envoie un lien valable 30 minutes, dont seule l’empreinte est stockée', async () => {
      const m = monter();
      const { email } = await compte(m);
      const avant = Date.now();
      const jeton = await demander(m, email);
      expect(m.capture.envoyes.at(-1)?.texte).toContain(
        `${URL_LIENS}/compte/mot-de-passe?jeton=${jeton}`,
      );
      const ligne = await prisma.jetonEmail.findUniqueOrThrow({
        where: { empreinte: empreinte(jeton) },
      });
      expect(ligne.objet).toBe('REINITIALISATION_MOT_DE_PASSE');
      expect(ligne.empreinte).not.toContain(jeton);
      const duree = ligne.expireLe.getTime() - avant;
      expect(duree).toBeGreaterThan(29 * 60_000);
      expect(duree).toBeLessThanOrEqual(30 * 60_000 + 5_000);
    });

    it('répond pareil pour un e-mail inconnu, sans rien envoyer', async () => {
      const m = monter();
      const { email } = await compte(m);
      const connu = await request(m.app)
        .post('/api/v1/auth/mot-de-passe-oublie')
        .send({ email })
        .expect(202);
      const inconnu = await request(m.app)
        .post('/api/v1/auth/mot-de-passe-oublie')
        .send({ email: nouvelEmail() })
        .expect(202);
      await m.liens?.attendreEnvois();
      expect(inconnu.body).toEqual(connu.body);
      expect(m.capture.envoyes.filter((e) => e.sujet.startsWith('Réinitialise'))).toHaveLength(1);
    });

    it('limite le nombre de demandes par adresse', async () => {
      const m = monter({ motDePasseOublieParCompte: 2 });
      const email = nouvelEmail();
      for (let i = 0; i < 2; i++) {
        await request(m.app).post('/api/v1/auth/mot-de-passe-oublie').send({ email }).expect(202);
      }
      const res = await request(m.app)
        .post('/api/v1/auth/mot-de-passe-oublie')
        .send({ email })
        .expect(429);
      expect(erreur(res).code).toBe('TROP_DE_TENTATIVES');
    });

    it('refuse une entrée invalide', async () => {
      const m = monter();
      await request(m.app)
        .post('/api/v1/auth/mot-de-passe-oublie')
        .send({ email: 'pas-un-email' })
        .expect(400);
      await request(m.app)
        .post('/api/v1/auth/reinitialiser')
        .send({ jeton: 'court', motDePasse: NOUVEAU })
        .expect(400);
    });

    it('répond 503 sans URL_LIENS', async () => {
      const m = monter({}, false);
      const res = await request(m.app)
        .post('/api/v1/auth/mot-de-passe-oublie')
        .send({ email: nouvelEmail() })
        .expect(503);
      expect(erreur(res).code).toBe('EMAILS_INDISPONIBLES');
    });
  });

  describe('réinitialisation', () => {
    it('change le mot de passe et ferme toutes les sessions ouvertes', async () => {
      const m = monter();
      const { email, jetons } = await compte(m);
      const { id } = await prisma.utilisateur.findUniqueOrThrow({ where: { email } });
      await prisma.appareilNotification.create({
        data: { jeton: `ExponentPushToken[${randomUUID()}]`, utilisateurId: id },
      });
      const jeton = await demander(m, email);
      // Jeton d'accès émis dans une seconde antérieure à la réinitialisation (iat en secondes).
      await attendre(1_100);
      await request(m.app)
        .post('/api/v1/auth/reinitialiser')
        .send({ jeton, motDePasse: NOUVEAU })
        .expect(204);

      await request(m.app)
        .get('/api/v1/auth/moi')
        .set('Authorization', `Bearer ${jetons.jetonAcces}`)
        .expect(401);
      expect(m.sessionsFermees).toEqual([id]);
      expect(await prisma.appareilNotification.count({ where: { utilisateurId: id } })).toBe(0);
      await request(m.app)
        .post('/api/v1/auth/rafraichir')
        .send({ jetonRafraichissement: jetons.jetonRafraichissement })
        .expect(401);
      await request(m.app)
        .post('/api/v1/auth/connexion')
        .send({ email, motDePasse: ANCIEN })
        .expect(401);
      const neuf = await request(m.app)
        .post('/api/v1/auth/connexion')
        .send({ email, motDePasse: NOUVEAU })
        .expect(200);
      await request(m.app)
        .get('/api/v1/auth/moi')
        .set('Authorization', `Bearer ${jetonsDe(neuf).jetonAcces}`)
        .expect(200);
    });

    it('refuse un lien déjà utilisé, et les autres liens demandés avant', async () => {
      const m = monter();
      const { email } = await compte(m);
      const premier = await demander(m, email);
      const second = await demander(m, email);
      await request(m.app)
        .post('/api/v1/auth/reinitialiser')
        .send({ jeton: second, motDePasse: NOUVEAU })
        .expect(204);
      for (const jeton of [second, premier]) {
        const res = await request(m.app)
          .post('/api/v1/auth/reinitialiser')
          .send({ jeton, motDePasse: 'encore-un-autre' })
          .expect(400);
        expect(erreur(res).code).toBe('LIEN_INVALIDE');
      }
    });

    it('refuse un lien expiré', async () => {
      const m = monter();
      const { email } = await compte(m);
      const jeton = await demander(m, email);
      await prisma.jetonEmail.update({
        where: { empreinte: empreinte(jeton) },
        data: { creeLe: new Date(Date.now() - 31 * 60_000), expireLe: new Date(Date.now() - 1) },
      });
      const res = await request(m.app)
        .post('/api/v1/auth/reinitialiser')
        .send({ jeton, motDePasse: NOUVEAU })
        .expect(400);
      expect(erreur(res).code).toBe('LIEN_INVALIDE');
      await request(m.app)
        .post('/api/v1/auth/connexion')
        .send({ email, motDePasse: ANCIEN })
        .expect(200);
    });

    it('refuse un lien inconnu, ou envoyé à une adresse qui a changé depuis', async () => {
      const m = monter();
      const { email } = await compte(m);
      const jeton = await demander(m, email);
      await request(m.app)
        .post('/api/v1/auth/reinitialiser')
        .send({ jeton: 'A'.repeat(43), motDePasse: NOUVEAU })
        .expect(400);
      await prisma.utilisateur.update({ where: { email }, data: { email: nouvelEmail() } });
      await request(m.app)
        .post('/api/v1/auth/reinitialiser')
        .send({ jeton, motDePasse: NOUVEAU })
        .expect(400);
    });

    it('donne un mot de passe à un compte Google et vaut vérification de l’adresse', async () => {
      const m = monter();
      const email = nouvelEmail();
      const pseudo = `g_${randomUUID().slice(0, 8)}`;
      await prisma.utilisateur.create({ data: { email, pseudo, pseudoCle: pseudo } });
      const jeton = await demander(m, email);
      await request(m.app)
        .post('/api/v1/auth/reinitialiser')
        .send({ jeton, motDePasse: NOUVEAU })
        .expect(204);
      await request(m.app)
        .post('/api/v1/auth/connexion')
        .send({ email, motDePasse: NOUVEAU })
        .expect(200);
      const compteMaj = await prisma.utilisateur.findUniqueOrThrow({ where: { email } });
      expect(compteMaj.emailVerifieLe).not.toBeNull();
    });

    it('n’envoie rien pour un compte supprimé', async () => {
      const m = monter();
      const { email } = await compte(m);
      await prisma.utilisateur.update({ where: { email }, data: { supprimeLe: new Date() } });
      const avant = m.capture.envoyes.length;
      await request(m.app).post('/api/v1/auth/mot-de-passe-oublie').send({ email }).expect(202);
      await m.liens?.attendreEnvois();
      expect(m.capture.envoyes).toHaveLength(avant);
    });
  });

  describe('vérification de l’adresse', () => {
    it('envoie un lien à l’inscription, qui vérifie l’adresse une seule fois', async () => {
      const m = monter();
      const { email } = await compte(m);
      expect(m.capture.envoyes.at(-1)?.sujet).toBe('Confirme ton adresse e-mail');
      const jeton = jetonRecu(m.capture, email);
      expect(
        (await prisma.utilisateur.findUniqueOrThrow({ where: { email } })).emailVerifieLe,
      ).toBeNull();
      const faux = await request(m.app)
        .post('/api/v1/auth/verifier-email')
        .send({ jeton, motDePasse: 'pas-le-bon-mot' })
        .expect(400);
      expect(erreur(faux).code).toBe('MOT_DE_PASSE_INCORRECT');
      await request(m.app)
        .post('/api/v1/auth/verifier-email')
        .send({ jeton, motDePasse: ANCIEN })
        .expect(204);
      expect(
        (await prisma.utilisateur.findUniqueOrThrow({ where: { email } })).emailVerifieLe,
      ).not.toBeNull();
      await request(m.app)
        .post('/api/v1/auth/verifier-email')
        .send({ jeton, motDePasse: ANCIEN })
        .expect(400);
    });

    it('ne laisse pas la victime vérifier le compte qu’un autre a créé à son adresse', async () => {
      // L'intrus s'inscrit avec l'adresse de la victime ; la victime reçoit le lien mais ignore
      // le mot de passe : l'adresse reste non vérifiée, donc pas de fusion Google ou Apple.
      const m = monter();
      const { email } = await compte(m);
      const jeton = jetonRecu(m.capture, email);
      await request(m.app)
        .post('/compte/verifier-email')
        .type('form')
        .send({ jeton, motDePasse: 'mot-de-passe-de-la-victime' })
        .expect(400);
      expect(
        (await prisma.utilisateur.findUniqueOrThrow({ where: { email } })).emailVerifieLe,
      ).toBeNull();
    });

    it('n’envoie rien quand l’e-mail est déjà pris', async () => {
      const m = monter();
      const { email } = await compte(m);
      const avant = m.capture.envoyes.length;
      await request(m.app)
        .post('/api/v1/auth/inscription')
        .send({ email, motDePasse: 'autre-mot-de-passe' })
        .expect(202);
      await m.liens?.attendreEnvois();
      expect(m.capture.envoyes).toHaveLength(avant);
    });

    it('n’accepte pas un lien de réinitialisation, ni l’inverse', async () => {
      const m = monter();
      const { email } = await compte(m);
      const verification = jetonRecu(m.capture, email);
      const reinitialisation = await demander(m, email);
      await request(m.app)
        .post('/api/v1/auth/verifier-email')
        .send({ jeton: reinitialisation, motDePasse: ANCIEN })
        .expect(400);
      await request(m.app)
        .post('/api/v1/auth/reinitialiser')
        .send({ jeton: verification, motDePasse: NOUVEAU })
        .expect(400);
    });
  });

  describe('pages des liens', () => {
    it('affiche le formulaire sans consommer le lien, puis change le mot de passe', async () => {
      const m = monter();
      const { email } = await compte(m);
      const jeton = await demander(m, email);
      const formulaire = await request(m.app)
        .get(`/compte/mot-de-passe?jeton=${jeton}`)
        .expect(200);
      expect(formulaire.text).toContain('name="motDePasse"');
      expect(formulaire.headers['cache-control']).toBe('no-store');

      const differents = await request(m.app)
        .post('/compte/mot-de-passe')
        .set('Origin', URL_LIENS)
        .type('form')
        .send({ jeton, motDePasse: NOUVEAU, confirmation: 'autre-chose-encore' })
        .expect(400);
      expect(differents.text).toContain('différents');

      const ok = await request(m.app)
        .post('/compte/mot-de-passe')
        .set('Origin', URL_LIENS)
        .type('form')
        .send({ jeton, motDePasse: NOUVEAU, confirmation: NOUVEAU })
        .expect(200);
      expect(ok.text).toContain('Mot de passe changé');

      const encore = await request(m.app)
        .post('/compte/mot-de-passe')
        .type('form')
        .send({ jeton, motDePasse: NOUVEAU, confirmation: NOUVEAU })
        .expect(400);
      expect(encore.text).toContain('Lien invalide');
      // Lien déjà servi : la page le dit dès l'ouverture, sans demander de mot de passe.
      await request(m.app).get(`/compte/mot-de-passe?jeton=${jeton}`).expect(404);
    });

    it('refuse un lien mal formé et confirme l’adresse par un bouton', async () => {
      const m = monter();
      const { email } = await compte(m);
      await request(m.app).get('/compte/mot-de-passe?jeton=%3Cscript%3E').expect(404);
      const jeton = jetonRecu(m.capture, email);
      const page = await request(m.app).get(`/compte/verifier-email?jeton=${jeton}`).expect(200);
      expect(page.text).toContain('name="motDePasse"');
      const ok = await request(m.app)
        .post('/compte/verifier-email')
        .type('form')
        .send({ jeton, motDePasse: ANCIEN })
        .expect(200);
      expect(ok.text).toContain('Adresse confirmée');
    });
  });
});
