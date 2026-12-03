import { Writable } from 'node:stream';
import request from 'supertest';
import { describe, expect, it } from 'vitest';

import { creerApplication } from './application';
import { ErreurApi, type CorpsErreur } from './erreurs';
import { creerJournal } from './journal';

function creer() {
  const lignes: string[] = [];
  const destination = new Writable({
    write(chunk: Buffer, _enc, cb) {
      lignes.push(chunk.toString());
      cb();
    },
  });
  const logger = creerJournal({ LOG_LEVEL: 'info' }, destination);
  const app = creerApplication(logger, (api) => {
    api.get('/boom', () => {
      throw new Error('secret interne postgres://user:mdp@hote/base');
    });
    api.get('/refus', () => {
      throw new ErreurApi(403, 'INTERDIT', 'Accès refusé.');
    });
  });
  return { app, lignes };
}

describe('GET /api/v1/health', () => {
  it('répond ok sans information sensible', async () => {
    const res = await request(creer().app).get('/api/v1/health');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ statut: 'ok' });
    expect(res.headers['x-powered-by']).toBeUndefined();
  });
});

describe("format d'erreur unique", () => {
  it('404 sur route inconnue, y compris hors /api/v1', async () => {
    for (const chemin of ['/api/v1/inconnu', '/']) {
      const res = await request(creer().app).get(chemin);
      expect(res.status).toBe(404);
      expect(res.body).toEqual({
        erreur: {
          code: 'NON_TROUVE',
          message: 'Ressource introuvable.',
          idRequete: res.headers['x-request-id'],
        },
      });
    }
  });

  it('400 sur JSON invalide', async () => {
    const res = await request(creer().app)
      .post('/api/v1/health')
      .set('Content-Type', 'application/json')
      .send('{pas du json');
    expect(res.status).toBe(400);
    expect((res.body as CorpsErreur).erreur.code).toBe('JSON_INVALIDE');
  });

  it('413 sur corps trop volumineux', async () => {
    const res = await request(creer().app)
      .post('/api/v1/health')
      .set('Content-Type', 'application/json')
      .send(JSON.stringify({ a: 'x'.repeat(200_000) }));
    expect(res.status).toBe(413);
    expect((res.body as CorpsErreur).erreur.code).toBe('CORPS_TROP_VOLUMINEUX');
  });

  it('500 générique sans fuite de détails ni de stack', async () => {
    const { app, lignes } = creer();
    const res = await request(app).get('/api/v1/boom');
    expect(res.status).toBe(500);
    expect((res.body as CorpsErreur).erreur.code).toBe('ERREUR_INTERNE');
    expect(JSON.stringify(res.body)).not.toMatch(/secret|postgres|mdp|at /);
    // La cause réelle reste dans les logs serveur.
    expect(lignes.join('')).toContain('erreur inattendue');
    // Le message d'erreur (qui peut citer des valeurs) n'est jamais journalisé.
    expect(lignes.join('')).not.toMatch(/secret interne|mdp/);
  });

  it('renvoie le message d’une ErreurApi volontaire', async () => {
    const res = await request(creer().app).get('/api/v1/refus');
    expect(res.status).toBe(403);
    expect((res.body as CorpsErreur).erreur).toMatchObject({
      code: 'INTERDIT',
      message: 'Accès refusé.',
    });
  });
});

describe('identifiant de requête et logs', () => {
  it('réutilise un X-Request-Id valide', async () => {
    const res = await request(creer().app).get('/api/v1/health').set('X-Request-Id', 'abc-12345');
    expect(res.headers['x-request-id']).toBe('abc-12345');
  });

  it('génère un identifiant si absent ou invalide', async () => {
    const sans = await request(creer().app).get('/api/v1/health');
    expect(sans.headers['x-request-id']).toMatch(/^[0-9a-f-]{36}$/);
    const invalide = await request(creer().app).get('/api/v1/health').set('X-Request-Id', 'a bé');
    expect(invalide.headers['x-request-id']).toMatch(/^[0-9a-f-]{36}$/);
  });

  it("journalise l'id de requête sans en-têtes sensibles ni query string", async () => {
    const { app, lignes } = creer();
    await request(app)
      .get('/api/v1/health?token=jeton-en-clair')
      .set('X-Request-Id', 'req-123456')
      .set('Authorization', 'Bearer SECRET-JWT')
      .set('Cookie', 'session=SECRET-COOKIE');
    const journal = lignes.join('');
    expect(journal).toContain('req-123456');
    expect(journal).not.toMatch(/SECRET|jeton-en-clair/);
  });
});

describe('autres erreurs 4xx', () => {
  it('garde le statut avec un code et un message génériques', async () => {
    const res = await request(creer().app)
      .post('/api/v1/health')
      .set('Content-Type', 'application/json; charset=inconnu')
      .send('{}');
    expect(res.status).toBe(415);
    expect((res.body as CorpsErreur).erreur.code).toBe('REQUETE_INVALIDE');
  });
});
