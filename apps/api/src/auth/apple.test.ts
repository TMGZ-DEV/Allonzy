// Connexion Apple (T15.2, #123) avec des jetons Apple simulés : clé RSA locale à la place des
// clés d'Apple, et faux serveur d'Apple pour la révocation (aucun appel réseau réel).
import { randomUUID } from 'node:crypto';

import type { Express } from 'express';
import {
  createLocalJWKSet,
  decodeProtectedHeader,
  errors,
  exportJWK,
  exportPKCS8,
  generateKeyPair,
  type JWTPayload,
  jwtVerify,
  SignJWT,
} from 'jose';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import type { JetonsSession, UtilisateurConnecte } from '@allonzy/shared';

import { creerApplication } from '../application';
import type { PrismaClient } from '../base';
import type { CorpsErreur } from '../erreurs';
import { creerJournal } from '../journal';
import { preparerBaseDeTest, urlDeTest } from '../test/base-de-test';
import { creerRevocateurApple, RevocateurApple, VerificateurApple } from './apple';
import { JetonsAcces } from './jetons';
import { LIMITES_PAR_DEFAUT, routesAuth } from './routes';
import { ServiceAuth } from './service';

const BUNDLE = 'com.tmgz.allonzy';
const EXPO_GO = 'host.exp.Exponent';
const SECRET = 'secret-de-test-'.padEnd(48, 'x');

const paire = await generateKeyPair('RS256');
const intruse = await generateKeyPair('RS256');
const cleApple = { ...(await exportJWK(paire.publicKey)), kid: 'cle-apple', alg: 'RS256' };
const clesApple = createLocalJWKSet({ keys: [cleApple] });

/** Jeton tel qu'Apple le rendrait au téléphone ; chaque champ est surchargeable. */
async function jetonApple(
  champs: JWTPayload = {},
  options: { cle?: Parameters<SignJWT['sign']>[0]; exp?: number } = {},
): Promise<string> {
  const maintenant = Math.floor(Date.now() / 1000);
  return new SignJWT({
    iss: 'https://appleid.apple.com',
    aud: BUNDLE,
    sub: '001234.abcd',
    iat: maintenant - 10,
    exp: options.exp ?? maintenant + 600,
    email_verified: 'true',
    ...champs,
  })
    .setProtectedHeader({ alg: 'RS256', kid: 'cle-apple' })
    .sign(options.cle ?? paire.privateKey);
}

describe('VerificateurApple', () => {
  const verificateur = new VerificateurApple([BUNDLE, EXPO_GO], clesApple);

  it('accepte un jeton valide et rend sujet, e-mail et application', async () => {
    expect(await verificateur.verifier(await jetonApple({ email: 'Ana@iCloud.com' }))).toEqual({
      sujet: '001234.abcd',
      email: 'ana@icloud.com',
      clientId: BUNDLE,
    });
    // E-mail masqué (relais privé), `email_verified` booléen, autre application admise.
    const relais = 'x7k2@privaterelay.appleid.com';
    expect(
      await verificateur.verifier(
        await jetonApple({
          email: relais,
          email_verified: true,
          is_private_email: true,
          aud: EXPO_GO,
        }),
      ),
    ).toEqual({ sujet: '001234.abcd', email: relais, clientId: EXPO_GO });
  });

  it('rend un e-mail null s’il est absent ou non vérifié', async () => {
    expect((await verificateur.verifier(await jetonApple()))?.email).toBeNull();
    expect(
      (await verificateur.verifier(await jetonApple({ email: 'a@b.fr', email_verified: 'false' })))
        ?.email,
    ).toBeNull();
  });

  it.each<[string, () => Promise<string>]>([
    ['une autre audience', () => jetonApple({ aud: 'com.pirate.app' })],
    ['un autre émetteur', () => jetonApple({ iss: 'https://pirate.exemple' })],
    ['un jeton expiré', () => jetonApple({}, { exp: Math.floor(Date.now() / 1000) - 600 })],
    ['une signature d’une autre clé', () => jetonApple({}, { cle: intruse.privateKey })],
    ['un sujet absent', () => jetonApple({ sub: undefined })],
    [
      'un jeton HS256',
      () =>
        new SignJWT({})
          .setProtectedHeader({ alg: 'HS256', kid: 'cle-apple' })
          .setIssuer('https://appleid.apple.com')
          .setAudience(BUNDLE)
          .setSubject('001234.abcd')
          .setIssuedAt()
          .setExpirationTime('1h')
          .sign(new TextEncoder().encode(SECRET)),
    ],
    [
      'un jeton alg: none',
      async () => {
        const [, corps] = (await jetonApple()).split('.');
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
  ])('répond 503 quand les clés d’Apple sont injoignables (%s)', async (_cas, panne) => {
    const enPanne = new VerificateurApple([BUNDLE], () => Promise.reject(panne));
    await expect(enPanne.verifier(await jetonApple())).rejects.toMatchObject({
      statut: 503,
      code: 'APPLE_INDISPONIBLE',
    });
  });
});

const paireCle = await generateKeyPair('ES256', { extractable: true });
const cleDeveloppeur = {
  equipeId: 'EQUIPE1234',
  cleId: 'CLE1234567',
  clePrivee: await exportPKCS8(paireCle.privateKey),
};

/** Jeton d'identité rendu par Apple avec l'échange du code. */
const jetonDuCode = await jetonApple();

/** Faux serveur d'Apple : rend les réponses données dans l'ordre et garde les requêtes. */
function fauxApple(...reponses: (Response | Error)[]) {
  const appels: { url: string; champs: URLSearchParams }[] = [];
  // Le révocateur appelle toujours fetch avec une URL texte et un corps texte.
  const appeler = vi.fn((url: string, init?: { body?: string }) => {
    appels.push({ url, champs: new URLSearchParams(init?.body) });
    const reponse = reponses.shift();
    return reponse instanceof Error || !reponse
      ? Promise.reject(reponse ?? new Error('appel inattendu'))
      : Promise.resolve(reponse);
  });
  return { appels, appeler: appeler as unknown as typeof fetch };
}

describe('RevocateurApple', () => {
  it('échange le code puis révoque le jeton obtenu, avec un secret client signé par notre clé', async () => {
    const apple = fauxApple(
      Response.json({
        refresh_token: 'rafraichissement-apple',
        access_token: 'acces',
        id_token: await jetonApple(),
      }),
      new Response(null, { status: 200 }),
    );
    await new RevocateurApple(cleDeveloppeur, apple.appeler).revoquer(
      BUNDLE,
      'code-123',
      '001234.abcd',
    );

    const [echange, revocation] = apple.appels;
    expect(echange?.url).toBe('https://appleid.apple.com/auth/token');
    expect(Object.fromEntries(echange?.champs ?? [])).toMatchObject({
      client_id: BUNDLE,
      code: 'code-123',
      grant_type: 'authorization_code',
    });
    expect(revocation?.url).toBe('https://appleid.apple.com/auth/revoke');
    expect(Object.fromEntries(revocation?.champs ?? [])).toMatchObject({
      client_id: BUNDLE,
      token: 'rafraichissement-apple',
      token_type_hint: 'refresh_token',
    });

    const secret = echange?.champs.get('client_secret') ?? '';
    expect(decodeProtectedHeader(secret)).toMatchObject({ alg: 'ES256', kid: 'CLE1234567' });
    const { payload } = await jwtVerify(secret, paireCle.publicKey, {
      issuer: 'EQUIPE1234',
      audience: 'https://appleid.apple.com',
      subject: BUNDLE,
    });
    expect((payload.exp ?? 0) - (payload.iat ?? 0)).toBeLessThanOrEqual(300);
  });

  it('refuse (401) un code expiré ou déjà utilisé, sans rien révoquer', async () => {
    const apple = fauxApple(Response.json({ error: 'invalid_grant' }, { status: 400 }));
    await expect(
      new RevocateurApple(cleDeveloppeur, apple.appeler).revoquer(BUNDLE, 'vieux', '001234.abcd'),
    ).rejects.toMatchObject({ statut: 401, code: 'CODE_APPLE_INVALIDE' });
    expect(apple.appels).toHaveLength(1);
  });

  it.each<[string, (Response | Error)[]]>([
    ['Apple injoignable', [new TypeError('fetch failed')]],
    ['Apple en panne', [new Response(null, { status: 500 })]],
    ['réponse sans jeton', [Response.json({})]],
    [
      'révocation refusée',
      [
        Response.json({ refresh_token: 'r', id_token: jetonDuCode }),
        new Response(null, { status: 500 }),
      ],
    ],
  ])('répond 503 si %s', async (_cas, reponses) => {
    const apple = fauxApple(...reponses);
    await expect(
      new RevocateurApple(cleDeveloppeur, apple.appeler).revoquer(BUNDLE, 'code', '001234.abcd'),
    ).rejects.toMatchObject({ statut: 503, code: 'APPLE_INDISPONIBLE' });
  });

  it('refuse (403) un code d’un autre compte Apple, sans révoquer', async () => {
    const apple = fauxApple(
      Response.json({ refresh_token: 'r', id_token: await jetonApple({ sub: 'autre' }) }),
    );
    await expect(
      new RevocateurApple(cleDeveloppeur, apple.appeler).revoquer(BUNDLE, 'code', '001234.abcd'),
    ).rejects.toMatchObject({ statut: 403, code: 'IDENTITE_APPLE_AUTRE' });
    expect(apple.appels).toHaveLength(1);
  });

  it('répond 503 avec une clé privée mal formée, sans appeler Apple', async () => {
    const apple = fauxApple();
    const cle = { ...cleDeveloppeur, clePrivee: '-----BEGIN PRIVATE KEY-----\nabc' };
    await expect(
      new RevocateurApple(cle, apple.appeler).revoquer(BUNDLE, 'code', '001234.abcd'),
    ).rejects.toMatchObject({ statut: 503 });
    expect(apple.appels).toHaveLength(0);
  });

  it('n’est créé qu’avec la clé complète', () => {
    expect(creerRevocateurApple({})).toBeUndefined();
    expect(
      creerRevocateurApple({ APPLE_TEAM_ID: 'EQUIPE1234', APPLE_CLE_ID: 'CLE1234567' }),
    ).toBeUndefined();
    expect(
      creerRevocateurApple({
        APPLE_TEAM_ID: 'EQUIPE1234',
        APPLE_CLE_ID: 'CLE1234567',
        APPLE_CLE_PRIVEE: cleDeveloppeur.clePrivee,
      }),
    ).toBeInstanceOf(RevocateurApple);
  });
});

const url = urlDeTest();

describe.skipIf(!url)('POST /auth/apple et révocation (allonzy_test)', () => {
  let prisma: PrismaClient;
  let service: ServiceAuth;
  const prefixe = `apple-${randomUUID().slice(0, 8)}`;
  let compteur = 0;

  beforeAll(() => {
    prisma = preparerBaseDeTest(url);
    service = new ServiceAuth({ prisma, jetonsAcces: new JetonsAcces(SECRET), coutBcrypt: 4 });
  }, 60_000);

  afterAll(async () => {
    await prisma.utilisateur.deleteMany({ where: { email: { startsWith: prefixe } } });
    await prisma.$disconnect();
  });

  function app(avecApple = true): Express {
    const jetonsAcces = new JetonsAcces(SECRET);
    const apple = avecApple ? new VerificateurApple([BUNDLE], clesApple) : undefined;
    return creerApplication(creerJournal({ LOG_LEVEL: 'silent' }), (api) => {
      api.use('/auth', routesAuth(service, jetonsAcces, LIMITES_PAR_DEFAUT, undefined, apple));
    });
  }

  function nouveauCompteApple() {
    compteur += 1;
    return {
      email: `${prefixe}-${String(compteur)}@privaterelay.appleid.com`,
      sub: `${prefixe}.sujet.${String(compteur)}`,
    };
  }

  const connexionApple = (a: Express, jetonIdentite: string, prenom?: string | null) =>
    request(a).post('/api/v1/auth/apple').send({ jetonIdentite, prenom });

  async function moi(a: Express, jetons: JetonsSession): Promise<UtilisateurConnecte> {
    const res = await request(a)
      .get('/api/v1/auth/moi')
      .set('Authorization', `Bearer ${jetons.jetonAcces}`)
      .expect(200);
    return res.body as UtilisateurConnecte;
  }

  it('crée le compte au premier passage avec l’e-mail masqué et garde le prénom', async () => {
    const a = app();
    const compte = nouveauCompteApple();
    const res = await connexionApple(a, await jetonApple(compte), '  Ana ');
    expect(res.status).toBe(200);
    expect(await moi(a, res.body as JetonsSession)).toMatchObject({
      email: compte.email,
      prenom: 'Ana',
      profilCree: false,
    });
    const enBase = await prisma.utilisateur.findUniqueOrThrow({
      where: { email: compte.email },
      select: { motDePasseHash: true, identites: { select: { fournisseur: true, sujet: true } } },
    });
    expect(enBase).toEqual({
      motDePasseHash: null,
      identites: [{ fournisseur: 'APPLE', sujet: compte.sub }],
    });
  });

  it('retrouve le même compte ensuite, sans e-mail ni prénom, et ne remplace pas le prénom', async () => {
    const a = app();
    const compte = nouveauCompteApple();
    const premier = await connexionApple(a, await jetonApple(compte), 'Ana');
    // Passage suivant : Apple ne renvoie plus le nom ; le jeton peut ne plus porter l'e-mail.
    const second = await connexionApple(a, await jetonApple({ sub: compte.sub }), 'Autre');
    expect(second.status).toBe(200);
    const [un, deux] = await Promise.all([
      moi(a, premier.body as JetonsSession),
      moi(a, second.body as JetonsSession),
    ]);
    expect(deux.id).toBe(un.id);
    expect(deux.prenom).toBe('Ana');
  });

  it('refuse (401) la création sans e-mail partagé', async () => {
    const res = await connexionApple(app(), await jetonApple({ sub: nouveauCompteApple().sub }));
    expect(res.status).toBe(401);
    expect((res.body as CorpsErreur).erreur.code).toBe('JETON_APPLE_INVALIDE');
  });

  it('refuse (409) un e-mail déjà utilisé par un compte e-mail, sans relier les comptes', async () => {
    const a = app();
    const compte = nouveauCompteApple();
    await request(a)
      .post('/api/v1/auth/inscription')
      .send({ email: compte.email, motDePasse: 'motdepasse-solide' })
      .expect(202);
    const res = await connexionApple(a, await jetonApple(compte));
    expect(res.status).toBe(409);
    expect((res.body as CorpsErreur).erreur.code).toBe('COMPTE_EXISTANT');
    expect(await prisma.identiteExterne.count({ where: { sujet: compte.sub } })).toBe(0);
  });

  it('refuse (401) un jeton invalide sans créer de compte', async () => {
    const compte = nouveauCompteApple();
    const res = await connexionApple(app(), await jetonApple({ ...compte, aud: 'com.pirate.app' }));
    expect(res.status).toBe(401);
    expect((res.body as CorpsErreur).erreur.code).toBe('JETON_APPLE_INVALIDE');
    expect(await prisma.utilisateur.count({ where: { email: compte.email } })).toBe(0);
  });

  it('refuse (400) un corps invalide, un prénom trop long ou des champs en trop', async () => {
    const a = app();
    const jeton = await jetonApple(nouveauCompteApple());
    await request(a).post('/api/v1/auth/apple').send({}).expect(400);
    await request(a)
      .post('/api/v1/auth/apple')
      .send({ jetonIdentite: jeton, prenom: 'a'.repeat(51) })
      .expect(400);
    await request(a)
      .post('/api/v1/auth/apple')
      .send({ jetonIdentite: jeton, email: 'x@y.fr' })
      .expect(400);
  });

  it('répond 503 quand la connexion Apple n’est pas configurée', async () => {
    const res = await connexionApple(app(false), await jetonApple(nouveauCompteApple()));
    expect(res.status).toBe(503);
    expect((res.body as CorpsErreur).erreur.code).toBe('APPLE_INDISPONIBLE');
  });

  describe('revoquerApple (suppression du compte, #3)', () => {
    async function compteRelie() {
      const compte = nouveauCompteApple();
      await connexionApple(app(), await jetonApple(compte)).expect(200);
      const { id } = await prisma.utilisateur.findUniqueOrThrow({
        where: { email: compte.email },
        select: { id: true },
      });
      return { ...compte, id };
    }

    it('révoque chez Apple puis délie l’identité du compte', async () => {
      const compte = await compteRelie();
      const revoquer = vi.fn(() => Promise.resolve());
      await service.revoquerApple(
        compte.id,
        { sujet: compte.sub, email: null, clientId: BUNDLE },
        'code-frais',
        { revoquer } as unknown as RevocateurApple,
      );
      expect(revoquer).toHaveBeenCalledWith(BUNDLE, 'code-frais', compte.sub);
      expect(await prisma.identiteExterne.count({ where: { sujet: compte.sub } })).toBe(0);
    });

    it('refuse (403) une identité Apple reliée à un autre compte, sans rien révoquer', async () => {
      const [moiMeme, autre] = [await compteRelie(), await compteRelie()];
      const revoquer = vi.fn(() => Promise.resolve());
      await expect(
        service.revoquerApple(
          moiMeme.id,
          { sujet: autre.sub, email: null, clientId: BUNDLE },
          'code',
          { revoquer } as unknown as RevocateurApple,
        ),
      ).rejects.toMatchObject({ statut: 403 });
      expect(revoquer).not.toHaveBeenCalled();
      expect(await prisma.identiteExterne.count({ where: { sujet: autre.sub } })).toBe(1);
    });

    it('garde l’identité si Apple refuse la révocation', async () => {
      const compte = await compteRelie();
      const apple = fauxApple(Response.json({ error: 'invalid_grant' }, { status: 400 }));
      await expect(
        service.revoquerApple(
          compte.id,
          { sujet: compte.sub, email: null, clientId: BUNDLE },
          'vieux',
          new RevocateurApple(cleDeveloppeur, apple.appeler),
        ),
      ).rejects.toMatchObject({ statut: 401 });
      expect(await prisma.identiteExterne.count({ where: { sujet: compte.sub } })).toBe(1);
    });
  });
});
