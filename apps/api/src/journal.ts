import { randomUUID } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { pino, type DestinationStream, type Logger } from 'pino';
import { pinoHttp } from 'pino-http';

import type { Config } from './config';

/** Champs jamais écrits dans les logs, à la racine d'un objet journalisé ou un niveau plus bas. */
const CHAMPS_SENSIBLES = [
  'motDePasse',
  'motDePasseHash',
  'jetonAcces',
  'jetonRafraichissement',
  'authorization',
  'cookie',
  'password',
  'token',
];

export const CHEMINS_MASQUES = [
  ...CHAMPS_SENSIBLES.flatMap((champ) => [champ, `*.${champ}`]),
  '*.headers.authorization',
  '*.headers.cookie',
  '*.headers["set-cookie"]',
];

const ID_REQUETE_VALIDE = /^[A-Za-z0-9._-]{8,64}$/;

/** Segment qui suit /invitation/ ou /invitations/ : un code d'invitation, à ne jamais journaliser. */
const CODE_DANS_CHEMIN = /(\/invitations?\/)[^/]+/g;

/** Chemin journalisé : sans query string ni code d'invitation. */
export function cheminJournalise(url: string): string {
  return (url.split('?')[0] ?? '').replace(CODE_DANS_CHEMIN, '$1[masqué]');
}

/**
 * Erreurs journalisées sans leur message : celui de Prisma ou de pg peut citer les valeurs
 * de la requête (e-mail, empreinte). Restent le type, le code et la pile sans sa 1re ligne.
 */
export function serialiserErreur(err: unknown): Record<string, unknown> {
  if (!(err instanceof Error)) return { type: typeof err };
  const code = (err as { code?: unknown }).code;
  return {
    type: err.constructor.name,
    ...(typeof code === 'string' ? { code } : {}),
    pile: err.stack
      ?.split('\n')
      .filter((ligne) => ligne.trimStart().startsWith('at '))
      .join('\n'),
  };
}

export function creerJournal(
  config: Pick<Config, 'LOG_LEVEL'>,
  destination?: DestinationStream,
): Logger {
  return pino(
    {
      level: config.LOG_LEVEL,
      // Garde-fou : ne jamais écrire de mot de passe ni de jeton, même journalisé par erreur.
      redact: { paths: CHEMINS_MASQUES, censor: '[masqué]' },
      serializers: { err: serialiserErreur },
    },
    destination,
  );
}

function idRequete(req: IncomingMessage, res: ServerResponse): string {
  const entrant = req.headers['x-request-id'];
  const id =
    typeof entrant === 'string' && ID_REQUETE_VALIDE.test(entrant) ? entrant : randomUUID();
  res.setHeader('X-Request-Id', id);
  return id;
}

/** Middleware : identifiant de requête, journal par requête (req.log) et ligne de fin de requête. */
export function middlewareJournal(logger: Logger) {
  return pinoHttp({
    logger,
    genReqId: idRequete,
    // Seuls l'id, la méthode et le chemin sont journalisés : ni en-têtes, ni query string, ni code d'invitation.
    serializers: {
      req: (req: { id: string; method: string; url: string }) => ({
        id: req.id,
        method: req.method,
        url: cheminJournalise(req.url),
      }),
      res: (res: { statusCode: number }) => ({ statusCode: res.statusCode }),
      err: serialiserErreur,
    },
  });
}
