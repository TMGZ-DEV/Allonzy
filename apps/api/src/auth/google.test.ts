// Connexion Google (T15.1, #122) avec des jetons Google simulés : clé RSA locale à la place des clés de Google.
import { randomUUID } from 'node:crypto';

import type { Express } from 'express';
import {
  createLocalJWKSet,
  errors,
  exportJWK,
  generateKeyPair,
  type JWTPayload,
  SignJWT,
} from 'jose';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import type { JetonsSession, UtilisateurConnecte } from '@allonzy/shared';

import { creerApplication } from '../application';
import type { PrismaClient } from '../base';
import type { CorpsErreur } from '../erreurs';
import { creerJournal } from '../journal';
import { preparerBaseDeTest, urlDeTest } from '../test/base-de-test';
import { VerificateurGoogle } from './google';
import { JetonsAcces } from './jetons';
import { LIMITES_PAR_DEFAUT, routesAuth } from './routes';
import { ServiceAuth } from './service';

const CLIENT_IOS = '123-ios.apps.googleusercontent.com';
const CLIENT_WEB = '123-web.apps.googleusercontent.com';
const SECRET = 'secret-de-test-'.padEnd(48, 'x');

const paire = await generateKeyPair('RS256');
const intruse = await generateKeyPair('RS256');
const cleGoogle = { ...(await exportJWK(paire.publicKey)), kid: 'cle-google', alg: 'RS256' };
const clesGoogle = createLocalJWKSet({ keys: [cleGoogle] });

/** Jeton tel que Google le rendrait au téléphone ; chaque champ est surchargeable. */
async function jetonGoogle(
  champs: JWTPayload = {},
  options: { cle?: Parameters<SignJWT['sign']>[0]; exp?: number } = {},
): Promise<string> {
  const maintenant = Math.floor(Date.now() / 1000);
  return new SignJWT({
    iss: 'https://accounts.google.com',
    aud: CLIENT_IOS,
    sub: '1000',
    iat: maintenant - 10,
    exp: options.exp ?? maintenant + 3600,
    email_verified: true,
    ...champs,
  })
    .setProtectedHeader({ alg: 'RS256', kid: 'cle-google' })
    .sign(options.cle ?? paire.privateKey);
}

describe('VerificateurGoogle', () => {
  const verificateur = new VerificateurGoogle([CLIENT_IOS, CLIENT_WEB], clesGoogle);
  const email = 'Ana@Gmail.com';

  it('accepte un jeton valide pour un de nos identifiants clients et rend sujet et e-mail', async () => {
    expect(await verificateur.verifier(await jetonGoogle({ email }))).toEqual({
      sujet: '1000',
      email: 'ana@gmail.com',
    });
    expect(
      await verificateur.verifier(await jetonGoogle({ email, iss: 'accounts.google.com' })),
    ).not.toBeNull();
    expect(
      await verificateur.verifier(await jetonGoogle({ email, aud: CLIENT_WEB })),
    ).not.toBeNull();
  });

  it.each<[string, () => Promise<string>]>([
    ['une autre audience', () => jetonGoogle({ email, aud: 'autre.apps.googleusercontent.com' })],
    ['un autre émetteur', () => jetonGoogle({ email, iss: 'https://pirate.exemple' })],
    ['un jeton expiré', () => jetonGoogle({ email }, { exp: Math.floor(Date.now() / 1000) - 600 })],
    ['une signature d’une autre clé', () => jetonGoogle({ email }, { cle: intruse.privateKey })],
    ['un e-mail non vérifié', () => jetonGoogle({ email, email_verified: false })],
    ['un e-mail absent', () => jetonGoogle()],
    [
      'un jeton HS256',
      () =>
        new SignJWT({ email, email_verified: true })
          .setProtectedHeader({ alg: 'HS256', kid: 'cle-google' })
          .setIssuer('https://accounts.google.com')
          .setAudience(CLIENT_IOS)
          .setSubject('1000')
          .setIssuedAt()
          .setExpirationTime('1h')
          .sign(new TextEncoder().encode(SECRET)),
    ],
    [
      'un jeton alg: none',
      async () => {
        const [, corps] = (await jetonGoogle({ email })).split('.');
        const entete = Buffer.from(JSON.stringify({ alg: 'none' })).toString('base64url');
        return `${entete}.${corps ?? ''}.`;
      },
    ],
    ['du texte quelconque', () => Promise.resolve('pas-un-jeton')],
  ])('refuse %s', async (_cas, fabriquer) => {
    expect(await verificateur.verifier(await fabriquer())).toBeNull();
  });

  it.each([
    ['délai dépassé', new errors.JWKSTimeout()],
    ['erreur réseau', new TypeError('fetch failed')],
  ])('répond 503 quand les clés de Google sont injoignables (%s)', async (_cas, panne) => {
    const enPanne = new VerificateurGoogle([CLIENT_IOS], () => Promise.reject(panne));
    await expect(enPanne.verifier(await jetonGoogle({ email }))).rejects.toMatchObject({
      statut: 503,
      code: 'GOOGLE_INDISPONIBLE',
    });
  });
});

const url = urlDeTest();

describe.skipIf(!url)('POST /auth/google (allonzy_test)', () => {
  let prisma: PrismaClient;
  const prefixe = `google-${randomUUID().slice(0, 8)}`;
  let compteur = 0;

  beforeAll(() => {
    prisma = preparerBaseDeTest(url);
  }, 60_000);

  afterAll(async () => {
    await prisma.utilisateur.deleteMany({ where: { email: { startsWith: prefixe } } });
    await prisma.$disconnect();
  });

  function app(avecGoogle = true): Express {
    const jetonsAcces = new JetonsAcces(SECRET);
    const service = new ServiceAuth({ prisma, jetonsAcces, coutBcrypt: 4 });
    const google = avecGoogle ? new VerificateurGoogle([CLIENT_IOS], clesGoogle) : undefined;
    return creerApplication(creerJournal({ LOG_LEVEL: 'silent' }), (api) => {
      api.use('/auth', routesAuth(service, jetonsAcces, LIMITES_PAR_DEFAUT, google));
    });
  }

  function nouveauCompteGoogle() {
    compteur += 1;
    return {
      email: `${prefixe}-${String(compteur)}@gmail.test`,
      sub: `${prefixe}-sujet-${String(compteur)}`,
    };
  }

  const connexionGoogle = async (a: Express, jetonIdentite: string) =>
    request(a).post('/api/v1/auth/google').send({ jetonIdentite });

  it('crée le compte au premier passage, sans mot de passe, profil à créer', async () => {
    const a = app();
    const compte = nouveauCompteGoogle();
    const res = await connexionGoogle(a, await jetonGoogle(compte));
    expect(res.status).toBe(200);
    const jetons = res.body as JetonsSession;
    expect(Object.keys(jetons).sort()).toEqual([
      'expireDans',
      'jetonAcces',
      'jetonRafraichissement',
    ]);

    const moi = await request(a)
      .get('/api/v1/auth/moi')
      .set('Authorization', `Bearer ${jetons.jetonAcces}`)
      .expect(200);
    expect(moi.body as UtilisateurConnecte).toMatchObject({
      email: compte.email,
      profilCree: false,
    });

    const enBase = await prisma.utilisateur.findUniqueOrThrow({
      where: { email: compte.email },
      select: { motDePasseHash: true, identites: { select: { fournisseur: true, sujet: true } } },
    });
    expect(enBase).toEqual({
      motDePasseHash: null,
      identites: [{ fournisseur: 'GOOGLE', sujet: compte.sub }],
    });
  });

  it('retrouve le même compte aux passages suivants, avec des jetons de session renouvelables', async () => {
    const a = app();
    const compte = nouveauCompteGoogle();
    const premier = (await connexionGoogle(a, await jetonGoogle(compte))).body as JetonsSession;
    const second = (await connexionGoogle(a, await jetonGoogle(compte))).body as JetonsSession;
    const ids = await Promise.all(
      [premier, second].map(async (j) => {
        const moi = await request(a)
          .get('/api/v1/auth/moi')
          .set('Authorization', `Bearer ${j.jetonAcces}`)
          .expect(200);
        return (moi.body as UtilisateurConnecte).id;
      }),
    );
    expect(ids[0]).toBe(ids[1]);
    expect(await prisma.utilisateur.count({ where: { email: compte.email } })).toBe(1);

    await request(a)
      .post('/api/v1/auth/rafraichir')
      .send({ jetonRafraichissement: second.jetonRafraichissement })
      .expect(200);
  });

  it('ne permet pas de se connecter par mot de passe à un compte créé par Google', async () => {
    const a = app();
    const compte = nouveauCompteGoogle();
    expect((await connexionGoogle(a, await jetonGoogle(compte))).status).toBe(200);
    // L'inscription par e-mail ne fait rien (e-mail pris) : aucun mot de passe n'est posé.
    await request(a)
      .post('/api/v1/auth/inscription')
      .send({ email: compte.email, motDePasse: 'motdepasse-solide' })
      .expect(202);
    await request(a)
      .post('/api/v1/auth/connexion')
      .send({ email: compte.email, motDePasse: 'motdepasse-solide' })
      .expect(401);
  });

  it('refuse (409) un e-mail déjà utilisé par un compte e-mail, sans relier les comptes', async () => {
    const a = app();
    const compte = nouveauCompteGoogle();
    await request(a)
      .post('/api/v1/auth/inscription')
      .send({ email: compte.email, motDePasse: 'motdepasse-solide' })
      .expect(202);
    const res = await connexionGoogle(a, await jetonGoogle(compte));
    expect(res.status).toBe(409);
    expect((res.body as CorpsErreur).erreur.code).toBe('COMPTE_EXISTANT');
    expect(await prisma.identiteExterne.count({ where: { sujet: compte.sub } })).toBe(0);
  });

  it('refuse un compte supprimé', async () => {
    const a = app();
    const compte = nouveauCompteGoogle();
    expect((await connexionGoogle(a, await jetonGoogle(compte))).status).toBe(200);
    await prisma.utilisateur.update({
      where: { email: compte.email },
      data: { supprimeLe: new Date() },
    });
    expect((await connexionGoogle(a, await jetonGoogle(compte))).status).toBe(401);
  });

  it('refuse (401) l’e-mail d’un compte supprimé, sans le relier', async () => {
    const a = app();
    const compte = nouveauCompteGoogle();
    await request(a)
      .post('/api/v1/auth/inscription')
      .send({ email: compte.email, motDePasse: 'motdepasse-solide' })
      .expect(202);
    await prisma.utilisateur.update({
      where: { email: compte.email },
      data: { supprimeLe: new Date() },
    });
    expect((await connexionGoogle(a, await jetonGoogle(compte))).status).toBe(401);
    expect(await prisma.identiteExterne.count({ where: { sujet: compte.sub } })).toBe(0);
  });

  it('refuse (401) un jeton invalide sans créer de compte', async () => {
    const a = app();
    const compte = nouveauCompteGoogle();
    const res = await connexionGoogle(
      a,
      await jetonGoogle({ ...compte, aud: 'autre.apps.googleusercontent.com' }),
    );
    expect(res.status).toBe(401);
    expect((res.body as CorpsErreur).erreur.code).toBe('JETON_GOOGLE_INVALIDE');
    expect(await prisma.utilisateur.count({ where: { email: compte.email } })).toBe(0);
  });

  it('refuse (400) un corps invalide ou avec des champs en trop', async () => {
    const a = app();
    await request(a).post('/api/v1/auth/google').send({}).expect(400);
    await request(a)
      .post('/api/v1/auth/google')
      .send({ jetonIdentite: await jetonGoogle(nouveauCompteGoogle()), email: 'x@y.fr' })
      .expect(400);
  });

  it('répond 503 quand la connexion Google n’est pas configurée', async () => {
    const res = await connexionGoogle(app(false), await jetonGoogle(nouveauCompteGoogle()));
    expect(res.status).toBe(503);
    expect((res.body as CorpsErreur).erreur.code).toBe('GOOGLE_INDISPONIBLE');
  });
});
