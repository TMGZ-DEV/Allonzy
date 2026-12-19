import { createHash, randomBytes } from 'node:crypto';

import { jwtVerify, SignJWT } from 'jose';

/** Durée de vie du jeton d'accès : 15 minutes. */
export const DUREE_ACCES_S = 15 * 60;
/** Durée de vie d'un jeton de rafraichissement : 30 jours (chaque renouvellement en émet un neuf). */
export const DUREE_RAFRAICHISSEMENT_MS = 30 * 24 * 60 * 60 * 1000;

const EMETTEUR = 'allonzy-api';
const AUDIENCE = 'allonzy-mobile';
const ALGORITHME = 'HS256';

/**
 * Dit si une session est encore ouverte : compte non supprimé et jeton émis après la dernière
 * fermeture des sessions (réinitialisation du mot de passe). `emisLe` : secondes depuis l'epoch.
 */
export type ControleSession = (utilisateurId: string, emisLe: number) => Promise<boolean>;

export class JetonsAcces {
  private readonly cle: Uint8Array;

  /** Sans `controleSession`, un jeton bien signé et non expiré suffit (tests unitaires). */
  constructor(
    secret: string,
    private readonly controleSession?: ControleSession,
  ) {
    this.cle = new TextEncoder().encode(secret);
  }

  signer(utilisateurId: string): Promise<string> {
    return new SignJWT({})
      .setProtectedHeader({ alg: ALGORITHME, typ: 'JWT' })
      .setSubject(utilisateurId)
      .setIssuer(EMETTEUR)
      .setAudience(AUDIENCE)
      .setIssuedAt()
      .setExpirationTime(Math.floor(Date.now() / 1000) + DUREE_ACCES_S)
      .sign(this.cle);
  }

  /** Renvoie l'identifiant de l'utilisateur, ou null si le jeton est invalide, expiré ou d'un autre algorithme. */
  async verifier(jeton: string): Promise<string | null> {
    return (await this.lire(jeton))?.utilisateurId ?? null;
  }

  /** Comme `verifier`, avec en plus l'instant d'expiration (ms depuis l'epoch). */
  async lire(jeton: string): Promise<{ utilisateurId: string; expireLe: number } | null> {
    try {
      const { payload } = await jwtVerify(jeton, this.cle, {
        algorithms: [ALGORITHME],
        issuer: EMETTEUR,
        audience: AUDIENCE,
        requiredClaims: ['sub', 'exp'],
      });
      if (!payload.sub || payload.exp === undefined) return null;
      if (this.controleSession) {
        // Jeton sans date d'émission : impossible de le situer avant ou après une fermeture.
        if (payload.iat === undefined) return null;
        if (!(await this.controleSession(payload.sub, payload.iat))) return null;
      }
      return { utilisateurId: payload.sub, expireLe: payload.exp * 1000 };
    } catch {
      return null;
    }
  }
}

/** Jeton de rafraichissement opaque : 32 octets aléatoires ; seule son empreinte est stockée. */
export function nouveauJetonRafraichissement(): string {
  return randomBytes(32).toString('base64url');
}

/** Empreinte SHA-256 hexadécimale (format imposé par la contrainte de la base). */
export function empreinte(jeton: string): string {
  return createHash('sha256').update(jeton).digest('hex');
}
