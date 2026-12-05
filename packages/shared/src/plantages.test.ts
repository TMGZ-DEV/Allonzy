import { describe, expect, it, vi } from 'vitest';

import {
  analyserDsn,
  creerEvenementPlantage,
  type EnvoyeurPlantages,
  envoyerPlantage,
  nettoyerTexte,
} from './index';

const CONTEXTE = {
  version: 'allonzy-api@1.2.3',
  environnement: 'dev',
  plateforme: 'node',
} as const;

describe('DSN', () => {
  it('donne l’adresse de l’envelope et la clé', () => {
    expect(analyserDsn('https://abc123@o1.ingest.de.sentry.io/456')).toEqual({
      url: 'https://o1.ingest.de.sentry.io/api/456/envelope/',
      cle: 'abc123',
      dsn: 'https://abc123@o1.ingest.de.sentry.io/456',
    });
    expect(analyserDsn('https://cle@glitchtip.exemple/chemin/7')?.url).toBe(
      'https://glitchtip.exemple/chemin/api/7/envelope/',
    );
  });

  it('refuse un DSN mal formé, sans clé, à secret ou en clair', () => {
    for (const dsn of [
      'pas une url',
      'https://o1.sentry.io/456',
      'https://cle:secret@o1.sentry.io/456',
      'http://cle@o1.sentry.io/456',
      'https://cle@o1.sentry.io/projet',
    ])
      expect(analyserDsn(dsn)).toBeNull();
  });
});

describe('nettoyage des messages', () => {
  it('masque e-mails, jetons, mots de passe et URL de base', () => {
    const texte = nettoyerTexte(
      'échec pour alice@exemple.fr avec Bearer abc.def eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.sig ' +
        'password=hunter2 postgresql://u:p@h/b',
    );
    for (const fuite of ['alice@', 'abc.def', 'eyJ', 'hunter2', 'u:p@h'])
      expect(texte).not.toContain(fuite);
    expect(texte).toContain('[e-mail]');
  });

  it('masque les longues chaînes aléatoires (jetons de renouvellement, clés)', () => {
    expect(nettoyerTexte('jeton 7f3a9c0e1b2d4f6a8c0e1b2d4f6a8c0e1b2d inconnu')).not.toContain(
      '7f3a9c0e',
    );
  });

  it('tronque les messages trop longs', () => {
    expect(nettoyerTexte('a '.repeat(1000)).length).toBeLessThanOrEqual(501);
  });
});

describe('événement', () => {
  it('porte version, environnement, type, message nettoyé et pile, sans utilisateur', () => {
    const erreur = new TypeError('lecture impossible pour bob@exemple.fr');
    erreur.stack =
      'TypeError: x\n    at lire (/app/src/a.ts:12:3)\n    at /app/src/b.ts:4:1\n    at f (address at index.android.bundle:1:999)';
    const evenement = creerEvenementPlantage(erreur, CONTEXTE, { idRequete: 'r1' });
    expect(evenement).toMatchObject({
      release: 'allonzy-api@1.2.3',
      environment: 'dev',
      platform: 'node',
      tags: { idRequete: 'r1' },
      exception: { values: [{ type: 'TypeError', value: 'lecture impossible pour [e-mail]' }] },
    });
    expect(evenement.event_id).toMatch(/^[0-9a-f]{32}$/);
    const json = JSON.stringify(evenement);
    expect(json).not.toContain('bob@');
    expect(json).not.toMatch(/"(user|request|breadcrumbs|contexts)"/);
    expect(json).toContain('"filename":"index.android.bundle","lineno":1,"colno":999');
    expect(json).toContain('"function":"lire","filename":"/app/src/a.ts"');
  });

  it('n’envoie pas le contenu d’une valeur levée qui n’est pas une Error', () => {
    const evenement = creerEvenementPlantage({ email: 'a@b.fr' }, CONTEXTE);
    expect(JSON.stringify(evenement)).not.toContain('a@b.fr');
  });
});

describe('messages qui citent des données', () => {
  it('n’envoie que le code d’une erreur Prisma', () => {
    const erreur = Object.assign(
      new Error('Invalid `prisma.message.create()` invocation:\n data: { texte: "rdv chez Zoé" }'),
      { name: 'PrismaClientKnownRequestError', code: 'P2002' },
    );
    const json = JSON.stringify(creerEvenementPlantage(erreur, CONTEXTE));
    expect(json).toContain('"value":"Prisma P2002"');
    expect(json).not.toContain('Zoé');
  });

  it('ne garde que la première ligne d’un message', () => {
    const erreur = new Error('échec de validation\n  nom: "Zoé Martin"');
    expect(JSON.stringify(creerEvenementPlantage(erreur, CONTEXTE))).not.toContain('Zoé');
  });

  it('ne lève pas sur une erreur exotique et raccourcit les chemins', () => {
    const erreur = new Error('x');
    Object.defineProperty(erreur, 'message', { value: 42 });
    erreur.stack = 'Error\n    at f (/home/quelquun/allonzy/apps/api/src/a.ts:1:2)';
    const json = JSON.stringify(creerEvenementPlantage(erreur, CONTEXTE));
    expect(json).toContain('"filename":"apps/api/src/a.ts"');
    expect(json).not.toContain('quelquun');
  });
});

describe('envoi', () => {
  const destination = analyserDsn('https://cle@sentry.exemple/1');

  it('poste une envelope avec la clé publique', async () => {
    const envoyer = vi.fn<EnvoyeurPlantages>().mockResolvedValue({ ok: true });
    const evenement = creerEvenementPlantage(new Error('x'), CONTEXTE);
    expect(destination).not.toBeNull();
    if (!destination) return;
    expect(await envoyerPlantage(destination, evenement, envoyer)).toBe(true);
    const [url, init] = envoyer.mock.calls[0] ?? [];
    expect(url).toBe('https://sentry.exemple/api/1/envelope/');
    expect(init?.headers['X-Sentry-Auth']).toContain('sentry_key=cle');
    const [entete = '', type = '', corps = ''] = init?.body.split('\n') ?? [];
    expect(JSON.parse(entete)).toMatchObject({ event_id: evenement.event_id });
    expect(JSON.parse(type)).toEqual({ type: 'event' });
    expect(JSON.parse(corps)).toEqual(evenement);
  });

  it('ne lève jamais : refus ou panne réseau rendent false', async () => {
    const evenement = creerEvenementPlantage(new Error('x'), CONTEXTE);
    if (!destination) throw new Error('DSN de test invalide');
    const refus = vi.fn<EnvoyeurPlantages>().mockResolvedValue({ ok: false });
    const panne = vi.fn<EnvoyeurPlantages>().mockRejectedValue(new Error('réseau'));
    expect(await envoyerPlantage(destination, evenement, refus)).toBe(false);
    expect(await envoyerPlantage(destination, evenement, panne)).toBe(false);
  });
});
