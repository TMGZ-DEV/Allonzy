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

export function creerJournal(
  config: Pick<Config, 'LOG_LEVEL'>,
  destination?: DestinationStream,
): Logger {
  return pino(
    {
      level: config.LOG_LEVEL,
      // Garde-fou : ne jamais écrire de mot de passe ni de jeton, même journalisé par erreur.
      redact: { paths: CHEMINS_MASQUES, censor: '[masqué]' },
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
    // Seuls l'id, la méthode et le chemin sont journalisés : ni en-têtes, ni query string.
    serializers: {
      req: (req: { id: string; method: string; url: string }) => ({
        id: req.id,
        method: req.method,
        url: req.url.split('?')[0],
      }),
      res: (res: { statusCode: number }) => ({ statusCode: res.statusCode }),
    },
  });
}
