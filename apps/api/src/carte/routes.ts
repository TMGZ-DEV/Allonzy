import {
  schemaIdentifiant,
  schemaLatitude,
  schemaLongitude,
  schemaRechercheLieux,
} from '@allonzy/shared';
import { Router } from 'express';
import { z } from 'zod';

import { exigerAuthentification, limiteur, QUINZE_MINUTES, utilisateurId } from '../auth/routes';
import type { JetonsAcces } from '../auth/jetons';
import type { PrismaClient } from '../base';
import { exigerMembre, membreCourant } from '../groupes/acces';
import { entrees } from '../validation';
import type { ServiceCarte } from './service';
import type { ServiceTrajets } from './trajets';

/**
 * Lectures de la carte par quart d'heure, par IP et aussi par compte : chacune peut interroger le
 * géocodage (deux lectures, carte et trajets, par ouverture de l'écran) ; large pour un usage
 * normal, freine un script qui épuiserait notre part de Nominatim et d'OSRM.
 */
export const LECTURES_CARTE_PAR_IP = 120;

/** Recherches de lieux et points touchés par quart d'heure et par compte (US21) : la file de Nominatim est commune à tous. */
export const CHOIX_LIEU_PAR_COMPTE = 60;

const params = z.strictObject({ groupeId: schemaIdentifiant });

/** Degrés reçus en texte dans l'adresse ; un texte vide est refusé, pas lu comme zéro. */
const degres = z
  .string()
  .regex(/^-?\d{1,3}(\.\d{1,15})?$/, 'Degrés décimaux attendus')
  .transform(Number);
const requetePoint = z.strictObject({
  latitude: degres.pipe(schemaLatitude),
  longitude: degres.pipe(schemaLongitude),
});

/** Carte des activités (T10.1), trajets (T10.2) et choix d'un lieu (US21) d'un groupe, réservés à ses membres actifs (montée à la racine de l'API). */
export function routesCarte(
  service: ServiceCarte,
  trajets: ServiceTrajets,
  prisma: PrismaClient,
  jetonsAcces: JetonsAcces,
  lecturesParIp = LECTURES_CARTE_PAR_IP,
  choixParCompte = CHOIX_LIEU_PAR_COMPTE,
): Router {
  const routes = Router();
  const acces = (parIp: number, parCompte: number) => [
    exigerAuthentification(jetonsAcces),
    limiteur(QUINZE_MINUTES, parIp),
    // Aussi par compte : plusieurs comptes derrière une IP, ou une IP qui change, restent bornés.
    limiteur(QUINZE_MINUTES, parCompte, {
      keyGenerator: (_req, res) => `compte:${utilisateurId(res)}`,
    }),
    exigerMembre(prisma),
  ];
  // Carte et trajets partagent les plafonds : un trajet peut aussi déclencher le géocodage.
  const lectures = acces(lecturesParIp, lecturesParIp);
  // Compteurs à part : choisir des lieux n'empêche pas d'ouvrir la carte, ni l'inverse.
  const choix = acces(lecturesParIp, choixParCompte);
  routes.get('/groupes/:groupeId/carte', ...lectures, async (req, res) => {
    entrees(req, { params });
    res.json(await service.carte(membreCourant(res).groupeId));
  });
  // Trajets entre activités consécutives du calendrier (T10.2).
  routes.get('/groupes/:groupeId/trajets', ...lectures, async (req, res) => {
    entrees(req, { params });
    res.json(await trajets.trajets(membreCourant(res).groupeId));
  });
  // Choix d'un lieu sur la carte (US21) : recherche, puis adresse d'un point touché.
  routes.get('/groupes/:groupeId/lieux', ...choix, async (req, res) => {
    const { requete } = entrees(req, { params, requete: schemaRechercheLieux });
    res.json(await service.chercherLieux(membreCourant(res).groupeId, requete.recherche));
  });
  routes.get('/groupes/:groupeId/lieux/adresse', ...choix, async (req, res) => {
    const { requete } = entrees(req, { params, requete: requetePoint });
    res.json(await service.adresse(requete));
  });
  return routes;
}
