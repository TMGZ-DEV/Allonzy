import { createServer } from 'node:http';

import { creerApplication } from './application';
import { VerificateurApple } from './auth/apple';
import { VerificateurGoogle } from './auth/google';
import { JetonsAcces } from './auth/jetons';
import { LIMITES_PAR_DEFAUT, routesAuth } from './auth/routes';
import { ServiceAuth } from './auth/service';
import { creerClientPrisma } from './base';
import { pagesInvitation } from './invitations/pages';
import { routesInvitations } from './invitations/routes';
import { ServiceInvitations } from './invitations/service';
import { ServiceProfil } from './profil/service';
import { routesProfil } from './profil/routes';
import { chargerConfig, ErreurConfiguration } from './config';
import { creerJournal } from './journal';
import { creerSuiviPlantages, surveillerProcessus } from './plantages';
import { creerTempsReel } from './temps-reel/serveur';

function refuser(message: string): never {
  process.stderr.write(`${message}\n`);
  process.exit(1);
}

try {
  const config = chargerConfig(process.env);
  const logger = creerJournal(config);
  const suiviPlantages = creerSuiviPlantages(config, logger);
  if (suiviPlantages) surveillerProcessus(suiviPlantages, logger);
  const prisma = creerClientPrisma(config.DATABASE_URL);
  const jetonsAcces = new JetonsAcces(config.JWT_SECRET);
  const serviceAuth = new ServiceAuth({ prisma, jetonsAcces });
  const app = creerApplication(
    logger,
    (api) => {
      const google =
        config.GOOGLE_CLIENT_IDS.length > 0
          ? new VerificateurGoogle(config.GOOGLE_CLIENT_IDS)
          : undefined;
      const apple =
        config.APPLE_CLIENT_IDS.length > 0
          ? new VerificateurApple(config.APPLE_CLIENT_IDS)
          : undefined;
      api.use('/auth', routesAuth(serviceAuth, jetonsAcces, LIMITES_PAR_DEFAUT, google, apple));
      api.use('/profil', routesProfil(new ServiceProfil(prisma), jetonsAcces));
      api.use(
        routesInvitations(
          new ServiceInvitations(prisma, { urlLiens: config.URL_LIENS }),
          prisma,
          jetonsAcces,
        ),
      );
    },
    {
      originesCors: config.CORS_ORIGINES,
      signalerPlantage: suiviPlantages?.signaler,
      pages: pagesInvitation({
        appleTeamId: config.APPLE_TEAM_ID,
        empreintesAndroid: config.ANDROID_EMPREINTES_SHA256,
      }),
    },
  );
  app.set('trust proxy', config.TRUST_PROXY);
  const serveur = createServer(app);
  // Socket.IO partage le port et le serveur HTTP de l'API.
  creerTempsReel(serveur, {
    prisma,
    jetonsAcces,
    logger,
    originesCors: config.CORS_ORIGINES,
  });
  serveur.listen(config.PORT, config.HOST, () => {
    logger.info({ hote: config.HOST, port: config.PORT }, 'API démarrée');
  });
  // Ex. EADDRINUSE : sans ce gestionnaire, l'erreur resterait non traitée.
  serveur.on('error', (err) => {
    logger.fatal({ err }, 'écoute impossible');
    process.exit(1);
  });
} catch (err) {
  // Refus de démarrer : cause sur stderr (message seulement, jamais la config), code 1.
  refuser(
    err instanceof ErreurConfiguration
      ? err.message
      : `Démarrage impossible : ${err instanceof Error ? err.message : 'erreur inconnue'}`,
  );
}
