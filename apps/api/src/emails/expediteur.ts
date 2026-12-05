// Envoi des e-mails de l'API (vérification d'adresse, réinitialisation du mot de passe).
// Deux transports : `capture` garde les e-mails sans rien envoyer (local, tests, serveur de
// développement) ; `resend` les envoie par l'API HTTP de Resend, sans dépendance ajoutée.
import { randomUUID } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import type { Logger } from 'pino';

import type { Config } from '../config';

export interface Email {
  a: string;
  sujet: string;
  texte: string;
  html: string;
}

export interface Expediteur {
  envoyer(email: Email): Promise<void>;
}

export class ErreurEnvoiEmail extends Error {}

/** Adresse journalisée sans la révéler : « t***@exemple.fr ». */
export function masquerAdresse(adresse: string): string {
  const [local = '', domaine = ''] = adresse.split('@');
  return `${local.slice(0, 1)}***@${domaine}`;
}

/** Nombre d'e-mails gardés en mémoire par la capture (les plus récents). */
export const CAPTURE_MAX = 50;

/**
 * Garde les e-mails sans jamais les envoyer : en mémoire (lus par les tests) et, si un dossier
 * est donné, dans un fichier texte par e-mail. Le journal ne cite ni le contenu ni l'adresse
 * complète : le contenu porte des liens à usage unique.
 */
export class ExpediteurCapture implements Expediteur {
  readonly envoyes: Email[] = [];

  constructor(
    private readonly options: { dossier?: string; logger?: Logger; enMemoire?: boolean } = {},
  ) {}

  async envoyer(email: Email): Promise<void> {
    if (this.options.enMemoire !== false) {
      this.envoyes.push(email);
      if (this.envoyes.length > CAPTURE_MAX) this.envoyes.shift();
    }
    let fichier: string | undefined;
    if (this.options.dossier) {
      fichier = join(
        this.options.dossier,
        `${new Date().toISOString().replace(/:/g, '-')}-${randomUUID()}.txt`,
      );
      const contenu = `À : ${email.a}\nSujet : ${email.sujet}\n\n${email.texte}\n`;
      try {
        await mkdir(this.options.dossier, { recursive: true, mode: 0o700 });
        await writeFile(fichier, contenu, { mode: 0o600 });
      } catch (err) {
        // Une capture ratée ne doit pas faire échouer la requête qui envoie l'e-mail.
        this.options.logger?.warn(
          { code: (err as NodeJS.ErrnoException).code },
          'écriture de l’e-mail capturé impossible',
        );
        fichier = undefined;
      }
    }
    this.options.logger?.info(
      { a: masquerAdresse(email.a), sujet: email.sujet, fichier },
      'e-mail capturé, non envoyé',
    );
  }
}

const URL_RESEND = 'https://api.resend.com/emails';
const DELAI_RESEND_MS = 10_000;

/** Envoi par l'API de Resend. Le suivi des ouvertures et des clics reste désactivé sur le domaine. */
export class ExpediteurResend implements Expediteur {
  constructor(
    private readonly options: { cle: string; expediteur: string; fetch?: typeof fetch },
  ) {}

  async envoyer(email: Email): Promise<void> {
    const envoyerRequete = this.options.fetch ?? fetch;
    let reponse: Response;
    try {
      reponse = await envoyerRequete(URL_RESEND, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${this.options.cle}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: this.options.expediteur,
          to: [email.a],
          subject: email.sujet,
          text: email.texte,
          html: email.html,
        }),
        signal: AbortSignal.timeout(DELAI_RESEND_MS),
      });
    } catch {
      throw new ErreurEnvoiEmail('Resend injoignable');
    }
    // Statut seul : la réponse d'erreur pourrait citer l'adresse du destinataire.
    if (!reponse.ok)
      throw new ErreurEnvoiEmail(`Resend a refusé l'e-mail (HTTP ${String(reponse.status)})`);
  }
}

/** Expéditeur choisi par la configuration (validée : `resend` a sa clé et son adresse). */
export function creerExpediteur(config: Config, logger: Logger): Expediteur {
  if (config.EMAIL_TRANSPORT === 'resend' && config.RESEND_API_KEY && config.EMAIL_EXPEDITEUR) {
    return new ExpediteurResend({
      cle: config.RESEND_API_KEY,
      expediteur: config.EMAIL_EXPEDITEUR,
    });
  }
  if (config.NODE_ENV === 'production') {
    logger.warn('EMAIL_TRANSPORT=capture : les e-mails sont gardés, jamais envoyés');
  }
  // Hors tests, rien ne lit la mémoire : en production, les liens n'y restent pas.
  return new ExpediteurCapture({
    dossier: config.EMAIL_DOSSIER_CAPTURE,
    logger,
    enMemoire: config.NODE_ENV !== 'production',
  });
}
