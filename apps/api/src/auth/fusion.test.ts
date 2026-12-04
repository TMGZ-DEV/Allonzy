// Un seul compte quelle que soit la méthode de connexion (T15.3, #124) : fusion et refus,
// avec des jetons Google et Apple simulés (clés RSA locales, aucun appel réseau).
import { randomUUID } from 'node:crypto';

import type { Express } from 'express';
import { createLocalJWKSet, exportJWK, generateKeyPair, type JWTPayload, SignJWT } from 'jose';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import type { JetonsSession, UtilisateurConnecte } from '@allonzy/shared';

import { creerApplication } from '../application';
import type { PrismaClient } from '../base';
import type { CorpsErreur } from '../erreurs';
import { creerJournal } from '../journal';
import { preparerBaseDeTest, urlDeTest } from '../test/base-de-test';
import { VerificateurApple } from './apple';
import { VerificateurGoogle } from './google';
import { JetonsAcces } from './jetons';
import { LIMITES_PAR_DEFAUT, routesAuth } from './routes';
import { ServiceAuth } from './service';

const CLIENT_GOOGLE = '123-ios.apps.googleusercontent.com';
const BUNDLE = 'com.tmgz.allonzy';
const SECRET = 'secret-de-test-'.padEnd(48, 'x');
const MOT_DE_PASSE = 'motdepasse-solide';

const paire = await generateKeyPair('RS256');
const cles = createLocalJWKSet({
  keys: [{ ...(await exportJWK(paire.publicKey)), kid: 'cle', alg: 'RS256' }],
});

async function jeton(emetteur: string, aud: string, champs: JWTPayload): Promise<string> {
  const maintenant = Math.floor(Date.now() / 1000);
  return new SignJWT({ iss: emetteur, aud, iat: maintenant - 10, exp: maintenant + 600, ...champs })
    .setProtectedHeader({ alg: 'RS256', kid: 'cle' })
    .sign(paire.privateKey);
}

const url = urlDeTest();

describe.skipIf(!url)('Fusion des méthodes de connexion (allonzy_test)', () => {
  let prisma: PrismaClient;
  let a: Express;
  const prefixe = `fusion-${randomUUID().slice(0, 8)}`;
  let compteur = 0;

  beforeAll(() => {
    prisma = preparerBaseDeTest(url);
    const jetonsAcces = new JetonsAcces(SECRET);
    const service = new ServiceAuth({ prisma, jetonsAcces, coutBcrypt: 4 });
    a = creerApplication(creerJournal({ LOG_LEVEL: 'silent' }), (api) => {
      api.use(
        '/auth',
        routesAuth(
          service,
          jetonsAcces,
          LIMITES_PAR_DEFAUT,
          new VerificateurGoogle([CLIENT_GOOGLE], cles),
          new VerificateurApple([BUNDLE], cles),
        ),
      );
    });
  }, 60_000);

  afterAll(async () => {
    await prisma.utilisateur.deleteMany({ where: { email: { startsWith: prefixe } } });
    await prisma.$disconnect();
  });

  function nouvelEmail(): string {
    compteur += 1;
    return `${prefixe}-${String(compteur)}@exemple.test`;
  }

  const google = async (email: string, sub = `g-${email}`) =>
    request(a)
      .post('/api/v1/auth/google')
      .send({
        jetonIdentite: await jeton('https://accounts.google.com', CLIENT_GOOGLE, {
          sub,
          email,
          email_verified: true,
        }),
      });

  const apple = async (email: string, sub = `a-${email}`) =>
    request(a)
      .post('/api/v1/auth/apple')
      .send({
        jetonIdentite: await jeton('https://appleid.apple.com', BUNDLE, {
          sub,
          email,
          email_verified: 'true',
        }),
      });

  const inscrire = (email: string) =>
    request(a)
      .post('/api/v1/auth/inscription')
      .send({ email, motDePasse: MOT_DE_PASSE })
      .expect(202);

  const connexion = (email: string) =>
    request(a).post('/api/v1/auth/connexion').send({ email, motDePasse: MOT_DE_PASSE });

  async function idDe(res: request.Response): Promise<string> {
    expect(res.status).toBe(200);
    const moi = await request(a)
      .get('/api/v1/auth/moi')
      .set('Authorization', `Bearer ${(res.body as JetonsSession).jetonAcces}`)
      .expect(200);
    return (moi.body as UtilisateurConnecte).id;
  }

  const identites = (email: string) =>
    prisma.identiteExterne.findMany({
      where: { utilisateur: { email } },
      select: { fournisseur: true },
      orderBy: { fournisseur: 'asc' },
    });

  it('marque l’e-mail comme vérifié à la création par Google ou Apple, pas par e-mail', async () => {
    const parGoogle = nouvelEmail();
    const parEmail = nouvelEmail();
    expect((await google(parGoogle)).status).toBe(200);
    await inscrire(parEmail);
    const comptes = await prisma.utilisateur.findMany({
      where: { email: { in: [parGoogle, parEmail] } },
      select: { email: true, emailVerifieLe: true, motDePasseHash: true },
    });
    const compteGoogle = comptes.find((c) => c.email === parGoogle);
    const compteEmail = comptes.find((c) => c.email === parEmail);
    expect(compteGoogle?.motDePasseHash).toBeNull();
    expect(compteGoogle?.emailVerifieLe).toBeInstanceOf(Date);
    expect(compteEmail?.emailVerifieLe).toBeNull();
  });

  it('relie Apple au compte créé par Google (e-mail vérifié des deux côtés) : même compte', async () => {
    const email = nouvelEmail();
    const id = await idDe(await google(email));
    expect(await idDe(await apple(email))).toBe(id);
    expect(await idDe(await google(email))).toBe(id);
    expect(await idDe(await apple(email))).toBe(id);
    expect(await identites(email)).toEqual([{ fournisseur: 'GOOGLE' }, { fournisseur: 'APPLE' }]);
  });

  it('relie Google à un compte e-mail dont l’adresse est vérifiée, mot de passe conservé', async () => {
    const email = nouvelEmail();
    await inscrire(email);
    await prisma.utilisateur.update({ where: { email }, data: { emailVerifieLe: new Date() } });
    const id = await idDe(await connexion(email));
    expect(await idDe(await google(email))).toBe(id);
    expect(await idDe(await connexion(email))).toBe(id);
  });

  it('refuse (409) la fusion avec un compte e-mail non vérifié et invite au mot de passe', async () => {
    const email = nouvelEmail();
    await inscrire(email);
    for (const res of [await google(email), await apple(email)]) {
      expect(res.status).toBe(409);
      const { erreur } = res.body as CorpsErreur;
      expect(erreur.code).toBe('COMPTE_EXISTANT');
      expect(erreur.message).toContain('ton e-mail et ton mot de passe');
    }
    expect(await identites(email)).toEqual([]);
  });

  it('refuse (409) un second compte du même fournisseur sur le même compte', async () => {
    const email = nouvelEmail();
    const id = await idDe(await google(email, `g-premier-${email}`));
    const res = await google(email, `g-second-${email}`);
    expect(res.status).toBe(409);
    expect((res.body as CorpsErreur).erreur.message).toContain('ta méthode habituelle');
    expect(await identites(email)).toEqual([{ fournisseur: 'GOOGLE' }]);
    expect(await idDe(await google(email, `g-premier-${email}`))).toBe(id);
  });

  it('refuse une fusion par Apple avec un e-mail non vérifié par Apple', async () => {
    const email = nouvelEmail();
    expect((await google(email)).status).toBe(200);
    const res = await request(a)
      .post('/api/v1/auth/apple')
      .send({
        jetonIdentite: await jeton('https://appleid.apple.com', BUNDLE, {
          sub: `a-${email}`,
          email,
          email_verified: 'false',
        }),
      });
    expect(res.status).toBe(401);
    expect(await identites(email)).toEqual([{ fournisseur: 'GOOGLE' }]);
  });

  it('deux fusions Apple simultanées donnent le même compte et une seule identité', async () => {
    const email = nouvelEmail();
    const id = await idDe(await google(email));
    const [r1, r2] = await Promise.all([apple(email), apple(email)]);
    expect(await idDe(r1)).toBe(id);
    expect(await idDe(r2)).toBe(id);
    expect(await identites(email)).toEqual([{ fournisseur: 'GOOGLE' }, { fournisseur: 'APPLE' }]);
  });

  it('n’attribue jamais de mot de passe à un compte créé par Google ou Apple', async () => {
    const email = nouvelEmail();
    expect((await apple(email)).status).toBe(200);
    await inscrire(email);
    expect((await connexion(email)).status).toBe(401);
    const compte = await prisma.utilisateur.findUniqueOrThrow({
      where: { email },
      select: { motDePasseHash: true },
    });
    expect(compte.motDePasseHash).toBeNull();
  });
});
