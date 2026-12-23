import { createServer } from 'node:http';

import { Router } from 'express';

import { routesAccueil } from './accueil/routes';
import { ServiceAccueil } from './accueil/service';
import { creerApplication } from './application';
import { creerRevocateurApple, VerificateurApple } from './auth/apple';
import { VerificateurGoogle } from './auth/google';
import { JetonsAcces } from './auth/jetons';
import { controleSession, ServiceLiensEmail } from './auth/liens-email';
import { pagesCompte } from './auth/pages';
import { LIMITES_PAR_DEFAUT, routesAuth } from './auth/routes';
import { ServiceAuth } from './auth/service';
import { creerClientPrisma } from './base';
import { pagesInvitation } from './invitations/pages';
import { routesCalendrier } from './calendrier/routes';
import { ServiceCalendrier } from './calendrier/service';
import { GeocodeurNominatim } from './carte/geocodeur';
import { ItineraireOsrm } from './carte/itineraire';
import { routesCarte } from './carte/routes';
import { ServiceCarte } from './carte/service';
import { ServiceTrajets } from './carte/trajets';
import { routesDisponibilites } from './disponibilites/routes';
import { ServiceDisponibilites } from './disponibilites/service';
import { routesDepenses } from './depenses/routes';
import { ServiceDepenses } from './depenses/service';
import { routesGalerie } from './galerie/routes';
import { ServiceGalerie } from './galerie/service';
import { routesListePersonnelle, ServiceListePersonnelle } from './listes/personnelle';
import { routesListes } from './listes/routes';
import { ServiceListes } from './listes/service';
import { routesPropositions } from './propositions/routes';
import { ServicePropositions } from './propositions/service';
import { routesGroupes } from './groupes/routes';
import { ServiceGroupes } from './groupes/service';
import { routesInvitations } from './invitations/routes';
import { ServiceInvitations } from './invitations/service';
import { routesMessages } from './messages/routes';
import { EnvoyeurExpo } from './notifications/expo';
import { routesNotifications } from './notifications/routes';
import { ServiceNotifications } from './notifications/service';
import { ServiceMessages } from './messages/service';
import { exigerConditions } from './profil/conditions';
import { pagesLegales } from './profil/pages-legales';
import { revocationApple } from './profil/revocation-apple';
import { ServiceProfil } from './profil/service';
import { configStockage, StockagePhotos } from './photos/stockage';
import { routesProfil } from './profil/routes';
import { chargerConfig, ErreurConfiguration } from './config';
import { creerExpediteur } from './emails/expediteur';
import { creerJournal } from './journal';
import { creerSuiviPlantages, surveillerProcessus } from './plantages';
import {
  creerTempsReel,
  diffuserMessage,
  diffuserModification,
  diffuserSuppression,
  fermerConnexions,
  retirerDuGroupe,
  type ServeurTempsReel,
  signalerAccueilModifie,
  signalerAjout,
  signalerGalerieModifiee,
  signalerListeModifiee,
} from './temps-reel/serveur';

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
  const jetonsAcces = new JetonsAcces(config.JWT_SECRET, controleSession(prisma));
  // Créé plus bas, avec le serveur HTTP ; lu seulement après une réinitialisation.
  const tempsReel: { io?: ServeurTempsReel } = {};
  // Les liens des e-mails mènent aux pages /compte/… de cette API : sans URL_LIENS, pas de lien.
  const liensEmail = config.URL_LIENS
    ? new ServiceLiensEmail({
        prisma,
        expediteur: creerExpediteur(config, logger),
        urlLiens: config.URL_LIENS,
        logger,
        surSessionsFermees: (id) => {
          if (tempsReel.io) fermerConnexions(tempsReel.io, id);
        },
      })
    : undefined;
  if (!liensEmail)
    logger.warn('URL_LIENS absente : ni vérification d’adresse ni mot de passe oublié');
  const serviceAuth = new ServiceAuth({ prisma, jetonsAcces, liensEmail });
  const pages = Router();
  pages.use(
    pagesInvitation({
      appleTeamId: config.APPLE_TEAM_ID,
      empreintesAndroid: config.ANDROID_EMPREINTES_SHA256,
    }),
  );
  pages.use(pagesLegales());
  if (liensEmail) pages.use(pagesCompte(liensEmail, LIMITES_PAR_DEFAUT.liensParIp));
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
      api.use(
        '/auth',
        routesAuth(serviceAuth, jetonsAcces, LIMITES_PAR_DEFAUT, google, apple, liensEmail),
      );
      const revocateurApple = creerRevocateurApple(config);
      if (apple && !revocateurApple) {
        logger.warn('clé Apple absente : la suppression d’un compte Apple ne révoque pas l’accès');
      }
      const cfgStockage = configStockage(config);
      const stockage = cfgStockage ? new StockagePhotos(cfgStockage) : undefined;
      const profil = new ServiceProfil(prisma, {
        // Couper les connexions fait aussi quitter tous les salons de groupe.
        surCompteSupprime: (id) => {
          if (tempsReel.io) fermerConnexions(tempsReel.io, id);
        },
        revoquerApple:
          apple && revocateurApple
            ? revocationApple(apple, serviceAuth, revocateurApple)
            : undefined,
        effacerPhoto: stockage
          ? (id, cle) =>
              stockage.supprimerPhotoProfil(id, cle).catch((err: unknown) => {
                logger.error({ err, utilisateurId: id }, 'photo de profil non effacée');
              })
          : undefined,
        effacerPhotoGalerie: stockage
          ? (groupeId, cle) =>
              stockage.supprimer(groupeId, cle).catch((err: unknown) => {
                logger.error({ err, groupeId }, 'photo de galerie non effacée');
              })
          : undefined,
      });
      api.use('/profil', routesProfil(profil, jetonsAcces));
      // Toutes les routes montées après exigent les conditions d'utilisation acceptées (T15.8).
      api.use(exigerConditions(prisma, jetonsAcces));
      const groupes = new ServiceGroupes(prisma, {
        surMembreAjoute: (groupeId, id) => {
          if (tempsReel.io) signalerAjout(tempsReel.io, groupeId, id);
        },
        surMembreRetire: (groupeId, id) => {
          if (tempsReel.io) retirerDuGroupe(tempsReel.io, groupeId, id);
        },
        effacerPhotoGalerie: stockage
          ? (groupeId, cle) =>
              stockage.supprimer(groupeId, cle).catch((err: unknown) => {
                logger.error({ err, groupeId }, 'photo de galerie non effacée');
              })
          : undefined,
      });
      api.use('/groupes', routesGroupes(groupes, prisma, jetonsAcces));
      // Service commun des notifications push (T11.0), à passer aux modules qui préviennent les membres.
      const notifications = new ServiceNotifications(prisma, {
        envoyeur: new EnvoyeurExpo(),
        logger,
      });
      const depenses = new ServiceDepenses(prisma, {
        // Sans attendre Expo : l'enregistrement ne dépend pas des notifications (T11.2).
        surCreation: (groupeId, auteurId, depense) => {
          void notifications.notifierDepense(groupeId, auteurId, depense);
        },
      });
      api.use(routesDepenses(depenses, prisma, jetonsAcces));
      const messages = new ServiceMessages(prisma, {
        stockage,
        surMessage: (message) => {
          // Le message est déjà enregistré : une diffusion en échec ne doit pas devenir un 500.
          try {
            if (tempsReel.io) diffuserMessage(tempsReel.io, message);
          } catch (err) {
            logger.error({ err, messageId: message.id }, 'diffusion du message en échec');
          }
          // Sans attendre Expo : l'envoi du message ne dépend pas des notifications (T11.1).
          void notifications.notifierMessage(message);
        },
        surModification: (message) => {
          // Le vote est déjà enregistré : même règle que pour un nouveau message.
          try {
            if (tempsReel.io) diffuserModification(tempsReel.io, message);
          } catch (err) {
            logger.error({ err, messageId: message.id }, 'diffusion du sondage en échec');
          }
        },
        surSuppression: (groupeId, messageId) => {
          // Le message est déjà effacé : même règle que pour un nouveau message.
          try {
            if (tempsReel.io) diffuserSuppression(tempsReel.io, groupeId, messageId);
          } catch (err) {
            logger.error({ err, messageId }, 'diffusion de la suppression en échec');
          }
        },
      });
      api.use(routesMessages(messages, prisma, jetonsAcces));
      const accueil = new ServiceAccueil(prisma, {
        surMotModifie: (groupeId) => {
          // Le mot est déjà enregistré : même règle que pour un nouveau message.
          try {
            if (tempsReel.io) signalerAccueilModifie(tempsReel.io, groupeId);
          } catch (err) {
            logger.error({ err, groupeId }, 'diffusion du mot du groupe en échec');
          }
        },
      });
      api.use(routesAccueil(accueil, prisma, jetonsAcces));
      api.use(routesPropositions(new ServicePropositions(prisma), prisma, jetonsAcces));
      api.use(routesCalendrier(new ServiceCalendrier(prisma), prisma, jetonsAcces));
      const carte = new ServiceCarte(prisma, new GeocodeurNominatim());
      api.use(
        routesCarte(carte, new ServiceTrajets(carte, new ItineraireOsrm()), prisma, jetonsAcces),
      );
      api.use(routesDisponibilites(new ServiceDisponibilites(prisma), prisma, jetonsAcces));
      const listes = new ServiceListes(prisma, {
        surListeModifiee: (groupeId) => {
          // L'élément est déjà enregistré : une diffusion en échec ne doit pas devenir un 500.
          try {
            if (tempsReel.io) signalerListeModifiee(tempsReel.io, groupeId);
          } catch (err) {
            logger.error({ err, groupeId }, 'diffusion de la liste en échec');
          }
        },
      });
      api.use(routesListes(listes, prisma, jetonsAcces));
      api.use(routesListePersonnelle(new ServiceListePersonnelle(prisma), jetonsAcces));
      api.use(routesNotifications(notifications, prisma, jetonsAcces));
      const galerie = new ServiceGalerie(prisma, stockage, {
        surGalerieModifiee: (groupeId) => {
          // La photo est déjà enregistrée : une diffusion en échec ne doit pas devenir un 500.
          try {
            if (tempsReel.io) signalerGalerieModifiee(tempsReel.io, groupeId);
          } catch (err) {
            logger.error({ err, groupeId }, 'diffusion de la galerie en échec');
          }
        },
      });
      api.use(routesGalerie(galerie, prisma, jetonsAcces));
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
      pages,
      versionAppMinimale: config.APP_VERSION_MINIMALE,
    },
  );
  app.set('trust proxy', config.TRUST_PROXY);
  const serveur = createServer(app);
  // Socket.IO partage le port et le serveur HTTP de l'API.
  tempsReel.io = creerTempsReel(serveur, {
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
