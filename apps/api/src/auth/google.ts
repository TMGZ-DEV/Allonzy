import { createRemoteJWKSet, errors, type JWTVerifyGetKey, jwtVerify } from 'jose';

import { ErreurApi } from '../erreurs';

/** Clés publiques de Google qui signent les jetons d'identité (mises en cache par jose). */
const URL_CLES_GOOGLE = new URL('https://www.googleapis.com/oauth2/v3/certs');
const EMETTEURS_GOOGLE = ['https://accounts.google.com', 'accounts.google.com'];

/** Identité Google vérifiée : `sujet` est l'identifiant stable du compte, l'e-mail est vérifié par Google. */
export interface IdentiteGoogle {
  sujet: string;
  email: string;
}

/**
 * Vérifie un jeton d'identité Google (OpenID Connect) : signature RS256 par une clé de Google,
 * émetteur, audience (un de nos identifiants clients), expiration, e-mail vérifié.
 */
export class VerificateurGoogle {
  private readonly cles: JWTVerifyGetKey;

  /** `cles` : remplaçable dans les tests par un jeu de clés local (jeton Google simulé). */
  constructor(
    private readonly clientIds: readonly string[],
    cles?: JWTVerifyGetKey,
  ) {
    if (clientIds.length === 0) throw new Error('au moins un identifiant client Google est requis');
    this.cles = cles ?? createRemoteJWKSet(URL_CLES_GOOGLE);
  }

  /**
   * Renvoie l'identité, ou null si le jeton est invalide ; 503 si les clés de Google sont injoignables.
   * shortcut: pas de `nonce` (le jeton voyage en HTTPS, audience imposée) : rejeu possible jusqu'à son expiration.
   */
  async verifier(jeton: string): Promise<IdentiteGoogle | null> {
    try {
      const { payload } = await jwtVerify(jeton, this.cles, {
        algorithms: ['RS256'],
        issuer: EMETTEURS_GOOGLE,
        audience: [...this.clientIds],
        requiredClaims: ['sub', 'exp', 'iat'],
      });
      const { sub, email, email_verified: emailVerifie } = payload;
      if (typeof sub !== 'string' || !sub || sub.length > 255) return null;
      if (typeof email !== 'string' || emailVerifie !== true) return null;
      return { sujet: sub, email: email.trim().toLowerCase() };
    } catch (err) {
      // Clés de Google injoignables (délai, réseau, réponse illisible) : panne, pas un jeton invalide.
      if (
        err instanceof errors.JWKSTimeout ||
        err instanceof errors.JWKSInvalid ||
        !(err instanceof errors.JOSEError)
      ) {
        throw new ErreurApi(503, 'GOOGLE_INDISPONIBLE', 'Connexion Google indisponible.');
      }
      return null;
    }
  }
}
