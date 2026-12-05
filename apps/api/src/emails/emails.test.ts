import { mkdtemp, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { pino } from 'pino';
import { describe, expect, it, vi } from 'vitest';

import { chargerConfig } from '../config';
import {
  CAPTURE_MAX,
  creerExpediteur,
  ErreurEnvoiEmail,
  ExpediteurCapture,
  ExpediteurResend,
  masquerAdresse,
} from './expediteur';
import { emailReinitialisationMotDePasse, emailVerificationAdresse } from './modeles';

const BASE = {
  NODE_ENV: 'test',
  PORT: '3000',
  DATABASE_URL: 'postgresql://u:p@127.0.0.1:5432/allonzy_test',
  JWT_SECRET: 'x'.repeat(43),
};
const CLE = 're_cleFactice1234567890';
const silencieux = pino({ level: 'silent' });

function liens(html: string): string[] {
  return [...html.matchAll(/(?:href|src)="([^"]*)"/g)].map((m) => m[1] ?? '');
}

describe('modèles d’e-mails', () => {
  const lien = 'https://allonzy.exemple/verifier?jeton=abc';

  it('sont en français et ne contiennent que le lien d’action, sans image ni suivi', () => {
    const emails = [
      emailVerificationAdresse({ a: 'a@b.fr', prenom: 'Léa', lien, dureeHeures: 24 }),
      emailReinitialisationMotDePasse({ a: 'a@b.fr', lien, dureeMinutes: 30 }),
    ];
    expect(emails.map((e) => e.sujet)).toEqual([
      'Confirme ton adresse e-mail',
      'Réinitialise ton mot de passe',
    ]);
    for (const email of emails) {
      expect(email.html).toContain('lang="fr"');
      expect(email.html).not.toMatch(/<img|<script|src=/i);
      expect(liens(email.html)).toEqual([lien]);
      expect(email.texte).toContain(lien);
    }
    expect(emails[0]?.texte).toMatch(/^Bonjour Léa,/);
    expect(emails[1]?.texte).toMatch(/^Bonjour,/);
  });

  it('échappe le prénom et refuse un lien qui n’est pas http(s)', () => {
    const email = emailVerificationAdresse({
      a: 'a@b.fr',
      prenom: '<b onclick="x">',
      lien,
      dureeHeures: 24,
    });
    expect(email.html).not.toContain('<b onclick');
    expect(email.html).toContain('&lt;b onclick=&quot;x&quot;&gt;');
    expect(() =>
      emailReinitialisationMotDePasse({
        a: 'a@b.fr',
        lien: 'javascript:alert(1)',
        dureeMinutes: 30,
      }),
    ).toThrow();
    expect(() =>
      emailReinitialisationMotDePasse({
        a: 'a@b.fr',
        lien: 'pas un lien jeton=xyz',
        dureeMinutes: 30,
      }),
    ).toThrow(expect.objectContaining({ message: 'lien d’e-mail invalide' }) as Error);
  });

  it('ramène le prénom à une ligne de 50 caractères au plus', () => {
    const email = emailVerificationAdresse({
      a: 'a@b.fr',
      prenom: `Léa\r\n\nClique ici : https://pirate.exemple ${'x'.repeat(60)}`,
      lien,
      dureeHeures: 24,
    });
    const premiereLigne = email.texte.split('\n')[0] ?? '';
    expect(premiereLigne).toMatch(/^Bonjour Léa Clique ici/);
    expect(premiereLigne.length).toBeLessThanOrEqual('Bonjour ,'.length + 50);
  });
});

describe('ExpediteurCapture', () => {
  const email = emailReinitialisationMotDePasse({
    a: 'tom@exemple.fr',
    lien: 'https://allonzy.exemple/r?j=secret',
    dureeMinutes: 30,
  });

  it('garde les e-mails en mémoire, sans envoi ni contenu dans le journal', async () => {
    const lignes: string[] = [];
    const logger = pino({}, { write: (l: string) => lignes.push(l) });
    const capture = new ExpediteurCapture({ logger });
    await capture.envoyer(email);
    expect(capture.envoyes).toEqual([email]);
    expect(lignes.join('')).toContain('t***@exemple.fr');
    expect(lignes.join('')).not.toMatch(/secret|tom@/);
  });

  it('journalise un échec d’écriture sans faire échouer l’envoi', async () => {
    const dossier = await mkdtemp(join(tmpdir(), 'allonzy-emails-'));
    try {
      const fichierBloquant = join(dossier, 'fichier');
      await writeFile(fichierBloquant, '');
      const capture = new ExpediteurCapture({ dossier: fichierBloquant, logger: silencieux });
      await expect(capture.envoyer(email)).resolves.toBeUndefined();
      expect(capture.envoyes).toEqual([email]);
    } finally {
      await rm(dossier, { recursive: true });
    }
  });

  it('ne garde que les derniers e-mails en mémoire', async () => {
    const capture = new ExpediteurCapture();
    for (let i = 0; i <= CAPTURE_MAX; i++) await capture.envoyer({ ...email, sujet: String(i) });
    expect(capture.envoyes).toHaveLength(CAPTURE_MAX);
    expect(capture.envoyes[0]?.sujet).toBe('1');
  });

  it('écrit chaque e-mail dans le dossier de capture, lisible par son seul propriétaire', async () => {
    const dossier = await mkdtemp(join(tmpdir(), 'allonzy-emails-'));
    try {
      await new ExpediteurCapture({ dossier: join(dossier, 'sous') }).envoyer(email);
      const [fichier] = await readdir(join(dossier, 'sous'));
      const chemin = join(dossier, 'sous', fichier ?? '');
      expect(await readFile(chemin, 'utf8')).toContain('https://allonzy.exemple/r?j=secret');
      expect((await stat(chemin)).mode & 0o077).toBe(0);
    } finally {
      await rm(dossier, { recursive: true });
    }
  });
});

describe('ExpediteurResend', () => {
  const email = emailVerificationAdresse({
    a: 'tom@exemple.fr',
    lien: 'https://allonzy.exemple/v',
    dureeHeures: 24,
  });

  it('envoie l’e-mail à l’API de Resend avec la clé en en-tête', async () => {
    const faux = vi.fn<typeof fetch>().mockResolvedValue(new Response('{"id":"1"}'));
    await new ExpediteurResend({ cle: CLE, expediteur: 'Allonzy <a@b.fr>', fetch: faux }).envoyer(
      email,
    );
    const [url, init] = faux.mock.calls[0] ?? [];
    expect(url).toBe('https://api.resend.com/emails');
    expect(init?.headers).toMatchObject({ Authorization: `Bearer ${CLE}` });
    expect(JSON.parse(init?.body as string)).toEqual({
      from: 'Allonzy <a@b.fr>',
      to: ['tom@exemple.fr'],
      subject: email.sujet,
      text: email.texte,
      html: email.html,
    });
  });

  it('signale un refus ou une panne sans citer la clé ni la réponse', async () => {
    const refus = vi
      .fn<typeof fetch>()
      .mockResolvedValue(new Response('{"message":"tom@exemple.fr invalide"}', { status: 422 }));
    const panne = vi.fn<typeof fetch>().mockRejectedValue(new Error(`échec ${CLE}`));
    for (const faux of [refus, panne]) {
      const erreur = await new ExpediteurResend({ cle: CLE, expediteur: 'a@b.fr', fetch: faux })
        .envoyer(email)
        .catch((e: unknown) => e);
      expect(erreur).toBeInstanceOf(ErreurEnvoiEmail);
      expect(String(erreur)).not.toMatch(/re_|tom@/);
    }
  });
});

describe('configuration de l’envoi', () => {
  it('capture par défaut, jamais Resend dans les tests', () => {
    expect(creerExpediteur(chargerConfig(BASE), silencieux)).toBeInstanceOf(ExpediteurCapture);
    expect(() =>
      chargerConfig({
        ...BASE,
        EMAIL_TRANSPORT: 'resend',
        EMAIL_EXPEDITEUR: 'a@b.fr',
        RESEND_API_KEY: CLE,
      }),
    ).toThrow('EMAIL_TRANSPORT (invalide)');
  });

  it('Resend exige sa clé et son adresse, sans citer la clé en cas d’erreur', () => {
    const dev = { ...BASE, NODE_ENV: 'development', EMAIL_TRANSPORT: 'resend' };
    expect(() => chargerConfig(dev)).toThrow(
      'EMAIL_EXPEDITEUR (manquante), RESEND_API_KEY (manquante)',
    );
    const erreur = (() => {
      try {
        chargerConfig({ ...dev, EMAIL_EXPEDITEUR: 'a@b.fr', RESEND_API_KEY: 'pas-une-cle' });
      } catch (e) {
        return String(e);
      }
      return '';
    })();
    expect(erreur).toContain('RESEND_API_KEY (invalide)');
    expect(erreur).not.toContain('pas-une-cle');
    const config = chargerConfig({
      ...dev,
      EMAIL_EXPEDITEUR: 'Allonzy <bonjour@allonzy.app>',
      RESEND_API_KEY: CLE,
    });
    expect(creerExpediteur(config, silencieux)).toBeInstanceOf(ExpediteurResend);
  });

  it('accepte « Nom <adresse> » ou l’adresse seule, pas un chevron orphelin', () => {
    for (const ok of ['Allonzy <bonjour@allonzy.app>', 'bonjour@allonzy.app'])
      expect(chargerConfig({ ...BASE, EMAIL_EXPEDITEUR: ok }).EMAIL_EXPEDITEUR).toBe(ok);
    expect(() => chargerConfig({ ...BASE, EMAIL_EXPEDITEUR: 'Allonzy bonjour@x.fr>' })).toThrow(
      'EMAIL_EXPEDITEUR',
    );
  });

  it('en production sans Resend : avertit et ne garde rien en mémoire', async () => {
    const lignes: string[] = [];
    const logger = pino({}, { write: (l: string) => lignes.push(l) });
    const expediteur = creerExpediteur(chargerConfig({ ...BASE, NODE_ENV: 'production' }), logger);
    expect(lignes.join('')).toContain('jamais envoyés');
    await expediteur.envoyer({ a: 'a@b.fr', sujet: 's', texte: 't', html: 'h' });
    expect((expediteur as ExpediteurCapture).envoyes).toEqual([]);
  });

  it('refuse un dossier de capture en production', () => {
    expect(() =>
      chargerConfig({ ...BASE, NODE_ENV: 'production', EMAIL_DOSSIER_CAPTURE: '.emails' }),
    ).toThrow('EMAIL_DOSSIER_CAPTURE');
  });

  it('refuse une adresse d’expédition avec un retour à la ligne', () => {
    expect(() => chargerConfig({ ...BASE, EMAIL_EXPEDITEUR: 'a@b.fr\nBcc: c@d.fr' })).toThrow(
      'EMAIL_EXPEDITEUR',
    );
  });

  it('masque l’adresse', () => {
    expect(masquerAdresse('tom@exemple.fr')).toBe('t***@exemple.fr');
  });
});
