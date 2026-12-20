import {
  CODE_MISE_A_JOUR_REQUISE,
  comparerVersions,
  decrireApplication,
  ENTETE_VERSION_APP,
  type InfosApplication,
  NOM_APPLICATION,
  schemaVersionApp,
} from '@allonzy/shared';
import cors from 'cors';
import express, { Router, type Express, type RequestHandler } from 'express';
import helmet from 'helmet';
import type { Logger } from 'pino';

import {
  creerGestionnaireErreurs,
  ErreurApi,
  routeNonTrouvee,
  type SignalerPlantage,
} from './erreurs';
import { middlewareJournal } from './journal';

/** Identité de l'API, fondée sur le type partagé avec l'application mobile. */
export const infosApi: InfosApplication = {
  nom: `${NOM_APPLICATION} API`,
  version: '0.0.0',
};

/** Taille maximale d'un corps JSON : l'API n'échange que des données courtes (photos : URL présignées). */
export const TAILLE_MAX_CORPS = '100kb';

export function descriptionApi(): string {
  return decrireApplication(infosApi);
}

export interface OptionsApplication {
  /** Origines web admises par CORS ; vide (défaut) : aucune requête d'un navigateur tiers. */
  originesCors?: readonly string[];
  /** Pages publiques servies hors de /api/v1 (repli des invitations, /.well-known, liens des e-mails). */
  pages?: Router;
  /** Suivi des plantages : reçoit chaque erreur 500 (absent : coupé, cas du local et des tests). */
  signalerPlantage?: SignalerPlantage;
  /** Version minimale de l'app mobile (absente : pas de mise à jour obligatoire). */
  versionAppMinimale?: string;
}

/**
 * Mise à jour obligatoire : refuse en 426 une app plus ancienne que `minimale`. Sans en-tête de
 * version (navigateur, Uptime Kuma, app d'avant T16.3) ou avec une valeur illisible, la requête
 * passe : seule une version annoncée et trop ancienne est bloquée.
 */
export function exigerVersionApp(minimale: string): RequestHandler {
  return (req, _res, next) => {
    const version = schemaVersionApp.safeParse(req.get(ENTETE_VERSION_APP));
    if (version.success && comparerVersions(version.data, minimale) < 0) {
      next(
        new ErreurApi(
          426,
          CODE_MISE_A_JOUR_REQUISE,
          'Une nouvelle version d’Allonzy est nécessaire. Mets l’app à jour pour continuer.',
        ),
      );
      return;
    }
    next();
  };
}

/**
 * Refuse en 403 toute requête de navigateur venue d'une origine non listée. L'app native
 * n'envoie pas d'en-tête Origin ; CORS seul n'empêcherait que la lecture de la réponse.
 */
function origineAdmise(origines: ReadonlySet<string>): RequestHandler {
  return (req, _res, next) => {
    const origine = req.headers.origin;
    if (origine === undefined || origines.has(origine)) {
      next();
      return;
    }
    next(new ErreurApi(403, 'ORIGINE_REFUSEE', 'Origine non autorisée.'));
  };
}

/** Crée l'application Express. `monter` ajoute des routes avant le 404 (futurs modules, tests). */
export function creerApplication(
  logger: Logger,
  monter?: (api: Router) => void,
  { originesCors = [], pages, signalerPlantage, versionAppMinimale }: OptionsApplication = {},
): Express {
  const app = express();
  app.disable('x-powered-by');
  app.use(middlewareJournal(logger));
  app.use(helmet());
  // Pages publiques avant le contrôle d'origine : leurs formulaires (liens des e-mails) sont
  // envoyés par le navigateur avec l'en-tête Origin de la page ; aucun ne s'appuie sur une session.
  if (pages) app.use(pages);
  app.use(origineAdmise(new Set(originesCors)));
  // Sans cookie : les jetons passent par l'en-tête Authorization, jamais `credentials`.
  app.use(cors({ origin: [...originesCors], maxAge: 600 }));
  app.use(express.json({ limit: TAILLE_MAX_CORPS }));

  const api = Router();
  if (versionAppMinimale) api.use(exigerVersionApp(versionAppMinimale));
  // Santé de l'API seulement (Uptime Kuma) ; la base sera ajoutée par #80.
  api.get('/health', (_req, res) => {
    res.json({ statut: 'ok' });
  });
  monter?.(api);
  app.use('/api/v1', api);

  app.use(routeNonTrouvee);
  app.use(creerGestionnaireErreurs(signalerPlantage));
  return app;
}
