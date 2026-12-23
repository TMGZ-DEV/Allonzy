import {
  type PhotosSupprimees,
  schemaAjoutPhotoGalerie,
  schemaDemandeEnvoisGalerie,
  schemaDemandeTelechargement,
  schemaIdentifiant,
  schemaSuppressionPhotos,
  schemaTriGalerie,
} from '@allonzy/shared';
import { once } from 'node:events';

import { type Request, type Response, Router } from 'express';
import { z } from 'zod';

import { exigerAuthentification, limiteur, QUINZE_MINUTES, utilisateurId } from '../auth/routes';
import type { JetonsAcces } from '../auth/jetons';
import { type PrismaClient, RoleMembre } from '../base';
import { ErreurApi } from '../erreurs';
import { exigerMembre, membreCourant } from '../groupes/acces';
import { entrees } from '../validation';
import type { ServiceGalerie, Telechargement } from './service';

/**
 * Écritures par IP et par quart d'heure : un envoi de 10 photos coûte 11 requêtes (URL, puis une
 * validation par photo) ; assez pour une trentaine d'envois, freine un script.
 */
export const ECRITURES_GALERIE_PAR_IP = 300;

/**
 * Téléchargements par IP et par quart d'heure (T07.5) : chacun peut peser jusqu'à 1 Go lu sur
 * Garage par l'API ; assez pour un usage normal, freine un script.
 */
export const TELECHARGEMENTS_PAR_IP = 30;

/** Délai au-delà duquel un client qui ne lit plus est coupé : il ne retient pas une lecture Garage. */
export const ATTENTE_CLIENT_MS = 60_000;

const params = z.strictObject({ groupeId: schemaIdentifiant });
const paramsPhoto = params.extend({ photoId: schemaIdentifiant });

const dejaEnCours = () =>
  new ErreurApi(
    429,
    'TELECHARGEMENT_EN_COURS',
    'Un téléchargement est déjà en cours. Attends qu’il se termine.',
  );

/**
 * Envoie le fichier en flux, au rythme du client. Une erreur avant le premier octet passe par le
 * gestionnaire d'erreurs ; après, la connexion est coupée : le client voit un téléchargement
 * incomplet (taille annoncée non atteinte), jamais un fichier tronqué présenté comme entier.
 */
async function envoyerFichier(
  req: Request,
  res: Response,
  fichier: Telechargement,
  attenteClientMs: number,
): Promise<void> {
  // Client parti : on arrête de lire Garage au lieu d'attendre un `drain` qui ne viendra pas.
  const fermee = new Promise<void>((resoudre) =>
    res.once('close', () => {
      resoudre();
    }),
  );
  const ecrire = async (morceau: Uint8Array) => {
    if (res.destroyed) throw new Error('Téléchargement interrompu par le client.');
    if (!res.headersSent) {
      res.status(200).set({
        'Content-Type': fichier.type,
        'Content-Length': String(fichier.taille),
        'Content-Disposition': `attachment; filename="${fichier.nom}"`,
        'Cache-Control': 'no-store',
      });
    }
    if (!res.write(morceau)) {
      const vidage = new AbortController();
      let minuterie: NodeJS.Timeout | undefined;
      const delai = new Promise<void>((resoudre) => {
        minuterie = setTimeout(() => {
          res.destroy();
          resoudre();
        }, attenteClientMs);
      });
      await Promise.race([once(res, 'drain', { signal: vidage.signal }), fermee, delai]).finally(
        () => {
          vidage.abort();
          clearTimeout(minuterie);
        },
      );
    }
  };
  try {
    await fichier.envoyer(ecrire);
  } catch (erreur) {
    if (!res.headersSent) throw erreur;
    // Coupure en plein envoi (client parti, fichier abîmé) : tracée, sans clé ni compte.
    req.log.warn({ err: erreur }, 'téléchargement interrompu');
    res.destroy(erreur instanceof Error ? erreur : undefined);
    return;
  }
  res.end();
}

/** Galerie photo d'un groupe, réservée à ses membres actifs (montée à la racine de l'API). */
export function routesGalerie(
  service: ServiceGalerie,
  prisma: PrismaClient,
  jetonsAcces: JetonsAcces,
  ecrituresParIp = ECRITURES_GALERIE_PAR_IP,
  telechargementsParIp = TELECHARGEMENTS_PAR_IP,
  attenteClientMs = ATTENTE_CLIENT_MS,
): Router {
  const routes = Router();
  // Un téléchargement à la fois par compte : un membre ne peut pas ouvrir des dizaines de flux lents.
  // shortcut: en mémoire, valable tant que l'API tourne sur une seule instance.
  const enCours = new Set<string>();

  routes.get(
    '/groupes/:groupeId/photos',
    exigerAuthentification(jetonsAcces),
    exigerMembre(prisma),
    async (req, res) => {
      const { requete } = entrees(req, { params, requete: schemaTriGalerie });
      res.json(await service.galerie(membreCourant(res).groupeId, utilisateurId(res), requete));
    },
  );

  routes.get(
    '/groupes/:groupeId/photos/telechargement',
    exigerAuthentification(jetonsAcces),
    limiteur(QUINZE_MINUTES, telechargementsParIp),
    exigerMembre(prisma),
    async (req, res) => {
      const { requete } = entrees(req, { params, requete: schemaDemandeTelechargement });
      const compte = utilisateurId(res);
      if (enCours.has(compte)) throw dejaEnCours();
      enCours.add(compte);
      try {
        const fichier = await service.telechargement(membreCourant(res).groupeId, requete);
        await envoyerFichier(req, res, fichier, attenteClientMs);
      } finally {
        enCours.delete(compte);
      }
    },
  );

  routes.post(
    '/groupes/:groupeId/photos/envois',
    exigerAuthentification(jetonsAcces),
    limiteur(QUINZE_MINUTES, ecrituresParIp),
    exigerMembre(prisma),
    async (req, res) => {
      const { corps } = entrees(req, { params, corps: schemaDemandeEnvoisGalerie });
      res.status(201).json(await service.preparerEnvois(membreCourant(res).groupeId, corps));
    },
  );

  routes.post(
    '/groupes/:groupeId/photos',
    exigerAuthentification(jetonsAcces),
    limiteur(QUINZE_MINUTES, ecrituresParIp),
    exigerMembre(prisma),
    async (req, res) => {
      const { corps } = entrees(req, { params, corps: schemaAjoutPhotoGalerie });
      const photo = await service.ajouter(membreCourant(res).groupeId, utilisateurId(res), corps);
      res.status(201).json(photo);
    },
  );

  routes.post(
    '/groupes/:groupeId/photos/suppression',
    exigerAuthentification(jetonsAcces),
    limiteur(QUINZE_MINUTES, ecrituresParIp),
    exigerMembre(prisma),
    async (req, res) => {
      const { corps } = entrees(req, { params, corps: schemaSuppressionPhotos });
      const membre = membreCourant(res);
      const { supprimees, echecs } = await service.supprimer(
        membre.groupeId,
        { utilisateurId: utilisateurId(res), admin: membre.role === RoleMembre.ADMIN },
        corps,
      );
      // Photos déjà retirées de la galerie : un fichier resté sur le stockage est seulement tracé.
      if (echecs > 0)
        req.log.warn({ echecs }, 'fichiers de photos supprimées restés sur le stockage');
      const reponse: PhotosSupprimees = { supprimees };
      res.json(reponse);
    },
  );

  // « J'aime » personnel (T07.8) : répétable sans erreur, sans prévenir les autres membres.
  routes.put(
    '/groupes/:groupeId/photos/:photoId/aime',
    exigerAuthentification(jetonsAcces),
    limiteur(QUINZE_MINUTES, ecrituresParIp),
    exigerMembre(prisma),
    async (req, res) => {
      const { params: chemin } = entrees(req, { params: paramsPhoto });
      await service.aimer(membreCourant(res).groupeId, utilisateurId(res), chemin.photoId);
      res.status(204).end();
    },
  );

  routes.delete(
    '/groupes/:groupeId/photos/:photoId/aime',
    exigerAuthentification(jetonsAcces),
    limiteur(QUINZE_MINUTES, ecrituresParIp),
    exigerMembre(prisma),
    async (req, res) => {
      const { params: chemin } = entrees(req, { params: paramsPhoto });
      await service.nePlusAimer(membreCourant(res).groupeId, utilisateurId(res), chemin.photoId);
      res.status(204).end();
    },
  );

  return routes;
}
