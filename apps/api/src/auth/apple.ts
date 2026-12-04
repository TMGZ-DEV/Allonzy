import {
  createRemoteJWKSet,
  decodeJwt,
  errors,
  importPKCS8,
  type JWTVerifyGetKey,
  jwtVerify,
  SignJWT,
} from 'jose';

import { ErreurApi } from '../erreurs';

/** Serveur d'identité d'Apple : émetteur des jetons, clés publiques, échange et révocation. */
const URL_APPLE = 'https://appleid.apple.com';
const URL_CLES_APPLE = new URL(`${URL_APPLE}/auth/keys`);
const DELAI_APPLE_MS = 10_000;

/**
 * Identité Apple vérifiée. `email` : réel ou relais privé (`…@privaterelay.appleid.com`), vérifié
 * par Apple ; null si l'utilisateur ne l'a pas partagé. `clientId` : application qui a reçu le jeton.
 */
export interface IdentiteApple {
  sujet: string;
  email: string | null;
  clientId: string;
}

function indisponible(): ErreurApi {
  return new ErreurApi(503, 'APPLE_INDISPONIBLE', 'Connexion Apple indisponible.');
}

/**
 * Vérifie un jeton d'identité Apple : signature RS256 par une clé d'Apple, émetteur, audience
 * (un de nos identifiants d'application), expiration.
 */
export class VerificateurApple {
  private readonly cles: JWTVerifyGetKey;

  /** `cles` : remplaçable dans les tests par un jeu de clés local (jeton Apple simulé). */
  constructor(
    private readonly clientIds: readonly string[],
    cles?: JWTVerifyGetKey,
  ) {
    if (clientIds.length === 0) throw new Error('au moins un identifiant client Apple est requis');
    this.cles = cles ?? createRemoteJWKSet(URL_CLES_APPLE);
  }

  /**
   * Renvoie l'identité, ou null si le jeton est invalide ; 503 si les clés d'Apple sont injoignables.
   * shortcut: pas de `nonce`, comme pour Google : rejeu possible jusqu'à l'expiration du jeton.
   */
  async verifier(jeton: string): Promise<IdentiteApple | null> {
    try {
      const { payload } = await jwtVerify(jeton, this.cles, {
        algorithms: ['RS256'],
        issuer: URL_APPLE,
        audience: [...this.clientIds],
        requiredClaims: ['sub', 'exp', 'iat'],
      });
      const { sub, aud, email, email_verified: emailVerifie } = payload;
      if (typeof sub !== 'string' || !sub || sub.length > 255) return null;
      // Apple met une seule audience : l'identifiant de l'application (bundle).
      const clientId = Array.isArray(aud) ? aud[0] : aud;
      if (typeof clientId !== 'string') return null;
      // Apple rend `email_verified` en booléen ou en texte selon les versions.
      const verifie = emailVerifie === true || emailVerifie === 'true';
      return {
        sujet: sub,
        email: typeof email === 'string' && verifie ? email.trim().toLowerCase() : null,
        clientId,
      };
    } catch (err) {
      if (
        err instanceof errors.JWKSTimeout ||
        err instanceof errors.JWKSInvalid ||
        !(err instanceof errors.JOSEError)
      ) {
        throw indisponible();
      }
      return null;
    }
  }
}

/** Clé « Sign in with Apple » du compte Apple Developer : signe le secret client (ES256). */
export interface CleApple {
  equipeId: string;
  cleId: string;
  /** Contenu du fichier .p8 (PKCS#8, PEM). */
  clePrivee: string;
}

/**
 * Révocation de l'accès Apple, exigée par l'App Store à la suppression du compte. Apple révoque
 * un jeton qu'il a émis : le code d'autorisation d'une connexion Apple récente est échangé
 * contre un jeton de rafraîchissement, révoqué aussitôt (aucun jeton Apple n'est gardé).
 */
export class RevocateurApple {
  constructor(
    private readonly cle: CleApple,
    /** Remplaçable dans les tests (aucun appel réel à Apple). */
    private readonly appeler: typeof fetch = fetch,
  ) {}

  /** Secret client : JWT court signé par notre clé, exigé par Apple à chaque appel. */
  private async secretClient(clientId: string): Promise<string> {
    // Clé mal formée : erreur de configuration, pas une erreur 500 brute pour l'utilisateur.
    const cle = await importPKCS8(this.cle.clePrivee, 'ES256').catch(() => {
      throw indisponible();
    });
    return new SignJWT({})
      .setProtectedHeader({ alg: 'ES256', kid: this.cle.cleId })
      .setIssuer(this.cle.equipeId)
      .setSubject(clientId)
      .setAudience(URL_APPLE)
      .setIssuedAt()
      .setExpirationTime('5m')
      .sign(cle);
  }

  private async poster(chemin: string, champs: Record<string, string>): Promise<Response> {
    try {
      return await this.appeler(`${URL_APPLE}${chemin}`, {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams(champs).toString(),
        signal: AbortSignal.timeout(DELAI_APPLE_MS),
      });
    } catch {
      throw indisponible();
    }
  }

  /**
   * Échange `codeAutorisation` (reçu par l'application `clientId`) et révoque le jeton obtenu,
   * seulement si le code appartient bien au compte Apple `sujet`.
   */
  async revoquer(clientId: string, codeAutorisation: string, sujet: string): Promise<void> {
    const secret = await this.secretClient(clientId);
    const echange = await this.poster('/auth/token', {
      client_id: clientId,
      client_secret: secret,
      code: codeAutorisation,
      grant_type: 'authorization_code',
    });
    if (echange.status === 400) {
      // Code expiré (5 min), déjà utilisé ou d'une autre application.
      throw new ErreurApi(401, 'CODE_APPLE_INVALIDE', 'Reconnecte-toi avec Apple pour confirmer.');
    }
    if (!echange.ok) throw indisponible();
    const corps: unknown = await echange.json().catch(() => null);
    const { refresh_token: jeton, id_token: jetonIdentite } =
      corps && typeof corps === 'object'
        ? (corps as { refresh_token?: unknown; id_token?: unknown })
        : {};
    if (typeof jeton !== 'string' || !jeton) throw indisponible();
    // Jeton d'identité reçu directement d'Apple (HTTPS) : décodé sans revérifier la signature.
    let sujetDuCode: unknown;
    try {
      sujetDuCode = typeof jetonIdentite === 'string' ? decodeJwt(jetonIdentite).sub : undefined;
    } catch {
      sujetDuCode = undefined;
    }
    if (sujetDuCode !== sujet) {
      throw new ErreurApi(403, 'IDENTITE_APPLE_AUTRE', 'Ce compte Apple n’est pas relié au tien.');
    }

    const revocation = await this.poster('/auth/revoke', {
      client_id: clientId,
      client_secret: secret,
      token: jeton,
      token_type_hint: 'refresh_token',
    });
    if (!revocation.ok) throw indisponible();
  }
}

/** Révocateur configuré par APPLE_TEAM_ID, APPLE_CLE_ID et APPLE_CLE_PRIVEE ; absent sans clé. */
export function creerRevocateurApple(config: {
  APPLE_TEAM_ID?: string;
  APPLE_CLE_ID?: string;
  APPLE_CLE_PRIVEE?: string;
}): RevocateurApple | undefined {
  const { APPLE_TEAM_ID: equipeId, APPLE_CLE_ID: cleId, APPLE_CLE_PRIVEE: clePrivee } = config;
  if (!equipeId || !cleId || !clePrivee) return undefined;
  return new RevocateurApple({ equipeId, cleId, clePrivee });
}
