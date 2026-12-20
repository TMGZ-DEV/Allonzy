import { CODE_MISE_A_JOUR_REQUISE, ENTETE_VERSION_APP } from '@allonzy/shared';
import request from 'supertest';
import { describe, expect, it } from 'vitest';

import { creerApplication } from './application';
import type { CorpsErreur } from './erreurs';
import { creerJournal } from './journal';

function creer(versionAppMinimale?: string) {
  const logger = creerJournal({ LOG_LEVEL: 'silent' });
  return creerApplication(
    logger,
    (api) => {
      api.post('/action', (_req, res) => {
        res.json({ fait: true });
      });
    },
    { versionAppMinimale },
  );
}

describe('mise à jour obligatoire (version minimale de l’app)', () => {
  it('426 MISE_A_JOUR_REQUISE pour une app plus ancienne, avant toute route', async () => {
    const res = await request(creer('0.10.0'))
      .post('/api/v1/action')
      .set(ENTETE_VERSION_APP, '0.9.5');
    expect(res.status).toBe(426);
    expect((res.body as CorpsErreur).erreur.code).toBe(CODE_MISE_A_JOUR_REQUISE);
  });

  it('laisse passer une version égale ou plus récente', async () => {
    for (const version of ['0.10.0', '0.10.1', '1.0.0']) {
      const res = await request(creer('0.10.0'))
        .post('/api/v1/action')
        .set(ENTETE_VERSION_APP, version);
      expect(res.status).toBe(200);
    }
  });

  it('laisse passer sans en-tête ou avec une valeur illisible (navigateur, supervision)', async () => {
    expect((await request(creer('9.0.0')).get('/api/v1/health')).status).toBe(200);
    const res = await request(creer('9.0.0'))
      .get('/api/v1/health')
      .set(ENTETE_VERSION_APP, 'pas-une-version');
    expect(res.status).toBe(200);
  });

  it('sans version minimale configurée, aucune app n’est bloquée', async () => {
    const res = await request(creer()).post('/api/v1/action').set(ENTETE_VERSION_APP, '0.0.1');
    expect(res.status).toBe(200);
  });
});
