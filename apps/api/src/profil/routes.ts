import {
  NOM_FICHIER_EXPORT,
  schemaAcceptationConditions,
  schemaCentresInteret,
  schemaCreationProfil,
  schemaModificationProfil,
  schemaSuppressionCompte,
} from '@allonzy/shared';
import { Router } from 'express';

import {
  exigerAuthentification,
  limiteur,
  QUINZE_MINUTES,
  UNE_HEURE_MS,
  utilisateurId,
} from '../auth/routes';
import type { JetonsAcces } from '../auth/jetons';
import { entrees } from '../validation';
import type { ServiceProfil } from './service';

/**
 * Essais de création ou de modification par IP et par quart d'heure : freine le test
 * en masse des pseudos pris.
 */
export const CREATIONS_PAR_IP = 20;

/** Exports par IP et par heure : un export lit toutes les lignes du compte. */
export const EXPORTS_PAR_IP = 10;

/** Routes du profil de l'utilisateur connecté (montées sous /profil). */
export function routesProfil(
  service: ServiceProfil,
  jetonsAcces: JetonsAcces,
  creationsParIp = CREATIONS_PAR_IP,
  exportsParIp = EXPORTS_PAR_IP,
): Router {
  const routes = Router();
  routes.use(exigerAuthentification(jetonsAcces));
  const limite = limiteur(QUINZE_MINUTES, creationsParIp);
  // Compteur à part : un export lit beaucoup de lignes, et ne doit pas user les essais de pseudo.
  const limiteExport = limiteur(UNE_HEURE_MS, exportsParIp);
  // Compteur à part : l'acceptation ne doit pas user les essais de pseudo, ni l'inverse.
  const limiteConditions = limiteur(QUINZE_MINUTES, creationsParIp);
  // Compteur à part : choisir ses centres d'intérêts ne doit pas user les essais de pseudo.
  const limiteCentres = limiteur(QUINZE_MINUTES, creationsParIp);

  routes.get('/', async (req, res) => {
    entrees(req);
    res.json(await service.lire(utilisateurId(res)));
  });

  routes.post('/', limite, async (req, res) => {
    const { corps } = entrees(req, { corps: schemaCreationProfil });
    res.status(201).json(await service.creer(utilisateurId(res), corps));
  });

  routes.put('/', limite, async (req, res) => {
    const { corps } = entrees(req, { corps: schemaModificationProfil });
    res.json(await service.modifier(utilisateurId(res), corps));
  });

  // Centres d'intérêts (T01.3) : la sélection complète remplace la précédente.
  routes.put('/centres-interet', limiteCentres, async (req, res) => {
    const { corps } = entrees(req, { corps: schemaCentresInteret });
    res.json(await service.modifierCentresInteret(utilisateurId(res), corps.centresInteret));
  });

  // Acceptation des conditions d'utilisation (T15.8), à la création du compte puis à chaque
  // nouvelle version.
  routes.post('/conditions', limiteConditions, async (req, res) => {
    const { corps } = entrees(req, { corps: schemaAcceptationConditions });
    await service.accepterConditions(utilisateurId(res), corps.version);
    res.status(204).end();
  });

  // Export de mes données (T15.7) : un fichier JSON à télécharger.
  routes.get('/export', limiteExport, async (req, res) => {
    entrees(req);
    const donnees = await service.exporter(utilisateurId(res));
    res
      .set('Cache-Control', 'no-store')
      .attachment(NOM_FICHIER_EXPORT)
      .type('json')
      .send(JSON.stringify(donnees, null, 2));
  });

  // Suppression du compte (T01.2) : la confirmation est demandée par l'application ; corps
  // facultatif pour révoquer l'accès Apple (T15.7).
  routes.delete('/', limite, async (req, res) => {
    const { corps } = entrees(req, { corps: schemaSuppressionCompte });
    await service.supprimer(utilisateurId(res), corps);
    res.status(204).end();
  });

  return routes;
}
