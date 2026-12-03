import { NOM_APPLICATION, decrireApplication, type InfosApplication } from '@allonzy/shared';
import express, { Router, type Express } from 'express';
import type { Logger } from 'pino';

import { gestionnaireErreurs, routeNonTrouvee } from './erreurs';
import { middlewareJournal } from './journal';

/** Identité de l'API, fondée sur le type partagé avec l'application mobile. */
export const infosApi: InfosApplication = {
  nom: `${NOM_APPLICATION} API`,
  version: '0.0.0',
};

export function descriptionApi(): string {
  return decrireApplication(infosApi);
}

/** Crée l'application Express. `monter` ajoute des routes avant le 404 (futurs modules, tests). */
export function creerApplication(logger: Logger, monter?: (api: Router) => void): Express {
  const app = express();
  app.disable('x-powered-by');
  app.use(middlewareJournal(logger));
  app.use(express.json());

  const api = Router();
  // Santé de l'API seulement (Uptime Kuma) ; la base sera ajoutée par #80.
  api.get('/health', (_req, res) => {
    res.json({ statut: 'ok' });
  });
  monter?.(api);
  app.use('/api/v1', api);

  app.use(routeNonTrouvee);
  app.use(gestionnaireErreurs);
  return app;
}
