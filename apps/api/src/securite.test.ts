// Protections de base de l'API (#83) : en-têtes, CORS, taille des corps, validation des entrées, logs.
import { Writable } from 'node:stream';

import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';

import { creerApplication } from './application';
import type { CorpsErreur } from './erreurs';
import { creerJournal } from './journal';
import { entrees } from './validation';

const WEB = 'https://web.allonzy.test';
const erreur = (res: { body: unknown }) => (res.body as CorpsErreur).erreur;

function creer(originesCors: string[] = []) {
  const logger = creerJournal({ LOG_LEVEL: 'silent' });
  return creerApplication(
    logger,
    (api) => {
      api.post('/echo/:id', (req, res) => {
        res.json(
          entrees(req, {
            corps: z.strictObject({ texte: z.string().max(10) }),
            params: z.strictObject({ id: z.uuid() }),
            requete: z.strictObject({ page: z.coerce.number().int().min(1) }).partial(),
          }),
        );
      });
      api.get('/sans-entree', (req, res) => {
        entrees(req);
        res.json({ ok: true });
      });
    },
    { originesCors },
  );
}

const ID = '7d1f8a52-6a4b-4c5e-9f00-0a1b2c3d4e5f';

describe('en-têtes de sécurité (helmet)', () => {
  it('sont posés sur chaque réponse', async () => {
    const res = await request(creer()).get('/api/v1/health');
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['x-frame-options']).toBe('SAMEORIGIN');
    expect(res.headers['strict-transport-security']).toContain('max-age=');
    expect(res.headers['content-security-policy']).toContain("default-src 'self'");
    expect(res.headers['x-powered-by']).toBeUndefined();
  });
});

describe('CORS limité aux origines prévues', () => {
  it('laisse passer une requête sans Origin (application native, supervision)', async () => {
    await request(creer()).get('/api/v1/health').expect(200);
  });

  it('refuse une origine non listée, y compris quand aucune n’est configurée', async () => {
    for (const app of [creer(), creer([WEB])]) {
      const res = await request(app).get('/api/v1/health').set('Origin', 'https://pirate.test');
      expect(res.status).toBe(403);
      expect(erreur(res).code).toBe('ORIGINE_REFUSEE');
      expect(res.headers['access-control-allow-origin']).toBeUndefined();
    }
  });

  it('autorise une origine listée, sans identifiants ni joker', async () => {
    const app = creer([WEB]);
    const res = await request(app).get('/api/v1/health').set('Origin', WEB).expect(200);
    expect(res.headers['access-control-allow-origin']).toBe(WEB);
    expect(res.headers['access-control-allow-credentials']).toBeUndefined();

    const pre = await request(app)
      .options('/api/v1/auth/connexion')
      .set('Origin', WEB)
      .set('Access-Control-Request-Method', 'POST')
      .set('Access-Control-Request-Headers', 'authorization,content-type');
    expect(pre.status).toBe(204);
    expect(pre.headers['access-control-allow-origin']).toBe(WEB);
  });
});

describe('taille maximale des requêtes', () => {
  it('refuse un corps JSON de plus de 100 ko (413)', async () => {
    const res = await request(creer())
      .post(`/api/v1/echo/${ID}`)
      .send({ texte: 'x'.repeat(101 * 1024) });
    expect(res.status).toBe(413);
    expect(erreur(res).code).toBe('CORPS_TROP_VOLUMINEUX');
  });

  it('n’accepte que du JSON comme corps', async () => {
    const res = await request(creer()).post(`/api/v1/echo/${ID}`).type('form').send('texte=salut');
    // Corps non lu : il manque donc à la validation.
    expect(res.status).toBe(400);
    expect(erreur(res).code).toBe('ENTREE_INVALIDE');
  });
});

describe('validation des entrées par Zod (corps, paramètres, requête)', () => {
  it('renvoie les entrées validées et converties', async () => {
    const res = await request(creer())
      .post(`/api/v1/echo/${ID}?page=2`)
      .send({ texte: 'salut' })
      .expect(200);
    expect(res.body).toEqual({
      corps: { texte: 'salut' },
      params: { id: ID },
      requete: { page: 2 },
    });
  });

  it.each([
    ['un corps invalide', `/api/v1/echo/${ID}`, { texte: 'beaucoup trop long' }],
    ['un champ de corps en trop', `/api/v1/echo/${ID}`, { texte: 'a', role: 'ADMIN' }],
    ['un paramètre de chemin invalide', '/api/v1/echo/pas-un-uuid', { texte: 'a' }],
    ['une requête invalide', `/api/v1/echo/${ID}?page=0`, { texte: 'a' }],
    ['un paramètre de requête inattendu', `/api/v1/echo/${ID}?admin=1`, { texte: 'a' }],
  ])('refuse %s (400) sans renvoyer la valeur', async (_cas, chemin, corps) => {
    const res = await request(creer()).post(chemin).send(corps);
    expect(res.status).toBe(400);
    expect(erreur(res).code).toBe('ENTREE_INVALIDE');
    expect(JSON.stringify(res.body)).not.toMatch(/beaucoup trop long|pas-un-uuid/);
  });

  it('refuse toute entrée sur une route qui n’en attend pas', async () => {
    const app = creer();
    await request(app).get('/api/v1/sans-entree').expect(200);
    await request(app).get('/api/v1/sans-entree?x=1').expect(400);
    await request(app).get('/api/v1/sans-entree').send({ x: 1 }).expect(400);
  });
});

describe('données sensibles dans les logs', () => {
  it('masque mots de passe et jetons, même journalisés par erreur', () => {
    const lignes: string[] = [];
    const logger = creerJournal(
      { LOG_LEVEL: 'info' },
      new Writable({
        write(chunk: Buffer, _enc, cb) {
          lignes.push(chunk.toString());
          cb();
        },
      }),
    );
    logger.info({ motDePasse: 'MDP-1', jetonAcces: 'JWT-1' }, 'racine');
    logger.info(
      { corps: { motDePasse: 'MDP-2', jetonRafraichissement: 'RT-2', motDePasseHash: 'H-2' } },
      'imbriqué',
    );
    const journal = lignes.join('');
    expect(journal).toContain('[masqué]');
    expect(journal).not.toMatch(/MDP-|JWT-|RT-|H-2/);
  });

  it('aucun mot de passe, jeton ni message d’erreur dans les logs d’une vraie requête', async () => {
    const lignes: string[] = [];
    const logger = creerJournal(
      { LOG_LEVEL: 'trace' },
      new Writable({
        write(chunk: Buffer, _enc, cb) {
          lignes.push(chunk.toString());
          cb();
        },
      }),
    );
    const app = creerApplication(logger, (api) => {
      api.post('/connexion-factice', (req) => {
        const { corps } = entrees(req, {
          corps: z.strictObject({ email: z.string(), motDePasse: z.string() }),
          requete: z.strictObject({ jeton: z.string() }),
        });
        // Comme une erreur Prisma qui cite les valeurs de la requête.
        throw new Error(`Unique constraint failed: ${corps.email} / ${corps.motDePasse}`);
      });
    });
    const res = await request(app)
      .post('/api/v1/connexion-factice?jeton=QS-SECRET')
      .set('Authorization', 'Bearer JWT-SECRET')
      .send({ email: 'alice@exemple.test', motDePasse: 'MDP-SECRET' });
    expect(res.status).toBe(500);
    expect(JSON.stringify(res.body)).not.toMatch(/SECRET|alice/);
    const journal = lignes.join('');
    expect(journal).toContain('erreur inattendue');
    expect(journal).not.toMatch(/SECRET|alice/);
  });

  it('masque le code d’invitation dans les chemins journalisés', async () => {
    const lignes: string[] = [];
    const logger = creerJournal(
      { LOG_LEVEL: 'info' },
      new Writable({
        write(chunk: Buffer, _enc, cb) {
          lignes.push(chunk.toString());
          cb();
        },
      }),
    );
    const app = creerApplication(logger);
    await request(app).post('/api/v1/invitations/CODE-SECRET-123/accepter');
    await request(app).get('/invitation/CODE-SECRET-456');
    const journal = lignes.join('');
    expect(journal).toContain('/invitations/[masqué]/accepter');
    expect(journal).not.toMatch(/CODE-SECRET/);
  });
});
