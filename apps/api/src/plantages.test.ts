import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';

import type { EnvoyeurPlantages } from '@allonzy/shared';

import { creerApplication } from './application';
import { chargerConfig } from './config';
import { type CorpsErreur, ErreurApi } from './erreurs';
import { creerJournal } from './journal';
import { creerSuiviPlantages, ENVOIS_PAR_MINUTE } from './plantages';

const DSN = 'https://clepublique@sentry.exemple/42';
const BASE = {
  NODE_ENV: 'production',
  PORT: '3000',
  DATABASE_URL: 'postgresql://u:p@127.0.0.1:5432/allonzy',
  JWT_SECRET: 'x'.repeat(43),
};
const journal = creerJournal({ LOG_LEVEL: 'silent' });

/** Suivi de test : jamais undefined avec un DSN et un environnement. */
function suiviDeTest(envoyer: EnvoyeurPlantages, version?: string) {
  const suivi = creerSuiviPlantages(
    { PLANTAGES_DSN: DSN, PLANTAGES_ENVIRONNEMENT: 'dev', PLANTAGES_VERSION: version },
    journal,
    envoyer,
  );
  if (!suivi) throw new Error('suivi attendu');
  return suivi;
}

/** Événement contenu dans le n-ième envoi (corps : en-tête, type, événement). */
function evenementEnvoye(envoyer: ReturnType<typeof vi.fn<EnvoyeurPlantages>>, n = 0) {
  const corps = envoyer.mock.calls[n]?.[1].body ?? '';
  return JSON.parse(corps.split('\n')[2] ?? 'null') as Record<string, unknown>;
}

function appAvecSuivi() {
  const fetch = vi.fn<EnvoyeurPlantages>().mockResolvedValue({ ok: true });
  const suivi = suiviDeTest(fetch, '1.4.0');
  const app = creerApplication(
    journal,
    (api) => {
      api.post('/boom/:code', () => {
        throw new Error(
          'échec pour alice@exemple.fr, jeton eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.x',
        );
      });
      api.get('/refus', () => {
        throw new ErreurApi(403, 'INTERDIT', 'Accès refusé.');
      });
    },
    { signalerPlantage: suivi.signaler },
  );
  return { app, fetch, suivi, evenement: () => evenementEnvoye(fetch) };
}

describe('suivi des plantages de l’API', () => {
  it('signale une erreur 500 avec la version et l’environnement, sans donnée personnelle', async () => {
    const { app, fetch, suivi, evenement } = appAvecSuivi();
    const res = await request(app)
      .post('/api/v1/boom/CODE-INVITATION')
      .set('Authorization', 'Bearer jeton-secret')
      .send({ email: 'bob@exemple.fr', motDePasse: 'hunter2hunter2', message: 'contenu privé' });
    expect(res.status).toBe(500);
    await suivi.attendre();
    expect(fetch).toHaveBeenCalledOnce();
    expect(fetch.mock.calls[0]?.[0]).toBe('https://sentry.exemple/api/42/envelope/');
    const envoye = evenement();
    expect(envoye).toMatchObject({
      release: 'allonzy-api@1.4.0',
      environment: 'dev',
      tags: { methode: 'POST', idRequete: (res.body as CorpsErreur).erreur.idRequete },
    });
    const json = JSON.stringify(envoye);
    for (const fuite of [
      'alice@',
      'bob@',
      'eyJ',
      'jeton-secret',
      'hunter2',
      'contenu privé',
      'CODE-INVITATION',
    ])
      expect(json).not.toContain(fuite);
  });

  it('ne signale pas les erreurs du client (4xx)', async () => {
    const { app, fetch, suivi } = appAvecSuivi();
    expect((await request(app).get('/api/v1/refus')).status).toBe(403);
    expect((await request(app).get('/api/v1/inconnue')).status).toBe(404);
    await suivi.attendre();
    expect(fetch).not.toHaveBeenCalled();
  });

  it('prend la version de package.json par défaut', async () => {
    const fetch = vi.fn<EnvoyeurPlantages>().mockResolvedValue({ ok: true });
    const suivi = suiviDeTest(fetch);
    suivi.signaler(new Error('x'), {});
    await suivi.attendre();
    expect(evenementEnvoye(fetch).release).toMatch(/^allonzy-api@\d+\.\d+\.\d+/);
  });

  it('un envoi raté ne casse pas la réponse', async () => {
    const { app, fetch, suivi } = appAvecSuivi();
    fetch.mockRejectedValue(new Error('réseau'));
    expect((await request(app).post('/api/v1/boom/x')).status).toBe(500);
    await suivi.attendre();
  });

  it('limite les envois par minute', async () => {
    const envoyer = vi.fn<EnvoyeurPlantages>().mockResolvedValue({ ok: true });
    let instant = 0;
    const suivi = creerSuiviPlantages(
      { PLANTAGES_DSN: DSN, PLANTAGES_ENVIRONNEMENT: 'dev' },
      journal,
      envoyer,
      () => instant,
    );
    for (let i = 0; i < ENVOIS_PAR_MINUTE + 5; i++) suivi?.signaler(new Error('x'), {});
    expect(envoyer).toHaveBeenCalledTimes(ENVOIS_PAR_MINUTE);
    instant = 60_000;
    suivi?.signaler(new Error('x'), {});
    expect(envoyer).toHaveBeenCalledTimes(ENVOIS_PAR_MINUTE + 1);
    await suivi?.attendre();
  });

  it('une erreur impossible à décrire n’empêche pas la réponse 500', async () => {
    const { fetch } = appAvecSuivi();
    const etrange = creerApplication(
      journal,
      (api) => {
        api.get('/etrange', () => {
          const erreur = new Error('x');
          Object.defineProperty(erreur, 'name', {
            get() {
              throw new Error('piège');
            },
          });
          throw erreur;
        });
      },
      { signalerPlantage: suiviDeTest(fetch).signaler },
    );
    expect((await request(etrange).get('/api/v1/etrange')).status).toBe(500);
  });

  it('est coupé sans DSN', () => {
    expect(creerSuiviPlantages({}, journal)).toBeUndefined();
  });
});

describe('configuration du suivi', () => {
  it('accepte un DSN en production avec son environnement', () => {
    const config = chargerConfig({
      ...BASE,
      PLANTAGES_DSN: DSN,
      PLANTAGES_ENVIRONNEMENT: 'dev',
    });
    expect(config.PLANTAGES_DSN).toBe(DSN);
  });

  it('refuse un DSN en local et dans les tests', () => {
    for (const NODE_ENV of ['development', 'test'])
      expect(() =>
        chargerConfig({ ...BASE, NODE_ENV, PLANTAGES_DSN: DSN, PLANTAGES_ENVIRONNEMENT: 'dev' }),
      ).toThrow('PLANTAGES_DSN');
  });

  it('exige l’environnement, refuse local/test et un DSN mal formé', () => {
    expect(() => chargerConfig({ ...BASE, PLANTAGES_DSN: DSN })).toThrow('PLANTAGES_ENVIRONNEMENT');
    for (const PLANTAGES_ENVIRONNEMENT of ['local', 'test', 'Dev!'])
      expect(() => chargerConfig({ ...BASE, PLANTAGES_DSN: DSN, PLANTAGES_ENVIRONNEMENT })).toThrow(
        'PLANTAGES_ENVIRONNEMENT',
      );
    expect(() =>
      chargerConfig({
        ...BASE,
        PLANTAGES_DSN: 'http://cle@sentry.exemple/42',
        PLANTAGES_ENVIRONNEMENT: 'dev',
      }),
    ).toThrow('PLANTAGES_DSN');
  });

  it('ne recopie jamais le DSN dans le message d’erreur', () => {
    try {
      chargerConfig({ ...BASE, NODE_ENV: 'test', PLANTAGES_DSN: DSN });
    } catch (err) {
      expect(String(err)).not.toContain('clepublique');
    }
  });
});
