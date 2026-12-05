import type { ErrorRequestHandler, RequestHandler } from 'express';

/** Corps unique de toute réponse d'erreur de l'API (contrat partagé avec le mobile). */
export interface CorpsErreur {
  erreur: {
    code: string;
    message: string;
    idRequete: string;
  };
}

/** Erreur métier volontaire : son message est destiné au client. */
export class ErreurApi extends Error {
  constructor(
    readonly statut: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

function corps(code: string, message: string, idRequete: unknown): CorpsErreur {
  return { erreur: { code, message, idRequete: String(idRequete) } };
}

export const routeNonTrouvee: RequestHandler = (req, res) => {
  res.status(404).json(corps('NON_TROUVE', 'Ressource introuvable.', req.id));
};

/** Signale une erreur 500 au suivi des plantages (src/plantages.ts) ; ne lève jamais. */
export type SignalerPlantage = (err: unknown, etiquettes: Record<string, string>) => void;

/** Gestionnaire d'erreurs final ; `signaler` reçoit les erreurs 500 (absent : suivi coupé). */
export function creerGestionnaireErreurs(signaler?: SignalerPlantage): ErrorRequestHandler {
  // Express reconnaît un gestionnaire d'erreurs à ses 4 paramètres.
  return (err, req, res, _next) => {
    traiterErreur(err, req, res, signaler);
  };
}

function traiterErreur(
  err: unknown,
  req: Parameters<ErrorRequestHandler>[1],
  res: Parameters<ErrorRequestHandler>[2],
  signaler: SignalerPlantage | undefined,
): void {
  // body-parser signale ses erreurs par un champ « type ».
  const type = (err as { type?: unknown } | null)?.type;
  let statut = 500;
  let corpsErreur = corps('ERREUR_INTERNE', 'Erreur interne du serveur.', req.id);

  if (err instanceof ErreurApi) {
    statut = err.statut;
    corpsErreur = corps(err.code, err.message, req.id);
  } else if (type === 'entity.parse.failed') {
    statut = 400;
    corpsErreur = corps(
      'JSON_INVALIDE',
      'Le corps de la requête n’est pas un JSON valide.',
      req.id,
    );
  } else if (type === 'entity.too.large') {
    statut = 413;
    corpsErreur = corps(
      'CORPS_TROP_VOLUMINEUX',
      'Le corps de la requête est trop volumineux.',
      req.id,
    );
  } else {
    // Autres erreurs 4xx d'Express/http-errors (ex. 415) : statut conservé, message générique.
    const e = err as { status?: unknown; statusCode?: unknown } | null;
    const brut = e?.status ?? e?.statusCode;
    if (typeof brut === 'number' && brut >= 400 && brut < 500) {
      statut = brut;
      corpsErreur = corps('REQUETE_INVALIDE', 'Requête invalide.', req.id);
    }
  }

  if (statut >= 500) {
    req.log.error({ err }, 'erreur inattendue');
    // Ni chemin ni paramètres (identifiants, codes d'invitation) : la méthode et l'id de requête suffisent.
    signaler?.(err, { idRequete: corpsErreur.erreur.idRequete, methode: req.method });
  }
  if (res.headersSent) {
    req.socket.destroy();
    return;
  }
  res.status(statut).json(corpsErreur);
}
