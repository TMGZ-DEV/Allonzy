import {
  schemaConnexion,
  schemaConnexionApple,
  schemaConnexionGoogle,
  schemaDeconnexion,
  schemaInscription,
  schemaJetonRafraichissement,
  schemaMotDePasseOublie,
  schemaReinitialisation,
  schemaVerificationEmail,
} from '@allonzy/shared';
import { type RequestHandler, type Response, Router } from 'express';
import { ipKeyGenerator, rateLimit, type Options } from 'express-rate-limit';

import { ErreurApi } from '../erreurs';
import { entrees } from '../validation';
import type { VerificateurApple } from './apple';
import type { VerificateurGoogle } from './google';
import type { JetonsAcces } from './jetons';
import type { ServiceLiensEmail } from './liens-email';
import type { ServiceAuth } from './service';

export const QUINZE_MINUTES = 15 * 60 * 1000;
const UNE_HEURE = 60 * 60 * 1000;

/** Nombre de requêtes admises par fenêtre (abaissables dans les tests). */
export interface LimitesAuth {
  connexionParIp: number;
  connexionEchecsParCompte: number;
  inscriptionParIp: number;
  rafraichissementParIp: number;
  /** Demandes de lien « mot de passe oublié », par heure. */
  motDePasseOublieParIp: number;
  motDePasseOublieParCompte: number;
  /** Usages de liens reçus par e-mail (API et pages /compte), par quart d'heure. */
  liensParIp: number;
}

export const LIMITES_PAR_DEFAUT: LimitesAuth = {
  connexionParIp: 20,
  connexionEchecsParCompte: 5,
  inscriptionParIp: 10,
  rafraichissementParIp: 60,
  motDePasseOublieParIp: 10,
  motDePasseOublieParCompte: 3,
  liensParIp: 30,
};

// shortcut: compteurs en mémoire (un seul processus d'API) ; un magasin partagé sera nécessaire à plusieurs instances.
export function limiteur(
  windowMs: number,
  limit: number,
  extra: Partial<Options> = {},
): RequestHandler {
  return rateLimit({
    windowMs,
    limit,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: (_req, _res, next) => {
      next(
        new ErreurApi(
          429,
          'TROP_DE_TENTATIVES',
          'Trop de tentatives, réessaie dans quelques minutes.',
        ),
      );
    },
    ...extra,
  });
}

export const UNE_HEURE_MS = UNE_HEURE;

/** Clé par compte : l'e-mail normalisé (tronqué à 254, longueur maximale d'un e-mail), sinon l'IP. */
export function cleCompte(req: Parameters<NonNullable<Options['keyGenerator']>>[0]): string {
  // Lecture brute avant validation : sert seulement de clé au compteur, jamais de donnée.
  // eslint-disable-next-line no-restricted-syntax
  const email: unknown = (req.body as { email?: unknown } | undefined)?.email;
  if (typeof email === 'string' && email.trim()) {
    return `compte:${email.trim().toLowerCase().slice(0, 254)}`;
  }
  return `ip:${ipKeyGenerator(req.ip ?? '')}`;
}

/** Identifiant de l'utilisateur authentifié par `exigerAuthentification`. */
export function utilisateurId(res: Response): string {
  const id: unknown = res.locals.utilisateurId;
  if (typeof id !== 'string') throw new Error('exigerAuthentification absent de cette route');
  return id;
}

/** Exige un jeton d'accès valide (`Authorization: Bearer …`). */
export function exigerAuthentification(jetonsAcces: JetonsAcces): RequestHandler {
  return (req, res, next) => {
    const [schema, jeton] = (req.headers.authorization ?? '').split(' ');
    if (schema !== 'Bearer' || !jeton) {
      next(new ErreurApi(401, 'NON_AUTHENTIFIE', 'Authentification requise.'));
      return;
    }
    jetonsAcces
      .verifier(jeton)
      .then((id) => {
        if (!id) throw new ErreurApi(401, 'NON_AUTHENTIFIE', 'Authentification requise.');
        res.locals.utilisateurId = id;
        next();
      })
      .catch(next);
  };
}

export function routesAuth(
  service: ServiceAuth,
  jetonsAcces: JetonsAcces,
  limites: LimitesAuth = LIMITES_PAR_DEFAUT,
  /** Absent (GOOGLE_CLIENT_IDS vide) : la connexion Google répond 503. */
  google?: VerificateurGoogle,
  /** Absent (APPLE_CLIENT_IDS vide) : la connexion Apple répond 503. */
  apple?: VerificateurApple,
  /** Absent (URL_LIENS non configurée) : mot de passe oublié et vérification répondent 503. */
  liensEmail?: ServiceLiensEmail,
): Router {
  const routes = Router();

  routes.post('/inscription', limiteur(UNE_HEURE, limites.inscriptionParIp), async (req, res) => {
    await service.inscrire(entrees(req, { corps: schemaInscription }).corps);
    // Même réponse que l'e-mail soit libre ou non : le client se connecte ensuite.
    res.status(202).json({ message: 'Inscription prise en compte, connecte-toi.' });
  });

  routes.post(
    '/connexion',
    limiteur(QUINZE_MINUTES, limites.connexionParIp),
    limiteur(QUINZE_MINUTES, limites.connexionEchecsParCompte, {
      keyGenerator: cleCompte,
      skipSuccessfulRequests: true,
    }),
    async (req, res) => {
      res.json(await service.connecter(entrees(req, { corps: schemaConnexion }).corps));
    },
  );

  routes.post('/google', limiteur(QUINZE_MINUTES, limites.connexionParIp), async (req, res) => {
    const { jetonIdentite } = entrees(req, { corps: schemaConnexionGoogle }).corps;
    if (!google) {
      throw new ErreurApi(503, 'GOOGLE_INDISPONIBLE', 'Connexion Google indisponible.');
    }
    const identite = await google.verifier(jetonIdentite);
    if (!identite) throw new ErreurApi(401, 'JETON_GOOGLE_INVALIDE', 'Connexion Google refusée.');
    res.json(await service.connecterAvecGoogle(identite));
  });

  routes.post('/apple', limiteur(QUINZE_MINUTES, limites.connexionParIp), async (req, res) => {
    const { jetonIdentite, prenom } = entrees(req, { corps: schemaConnexionApple }).corps;
    if (!apple) throw new ErreurApi(503, 'APPLE_INDISPONIBLE', 'Connexion Apple indisponible.');
    const identite = await apple.verifier(jetonIdentite);
    if (!identite) throw new ErreurApi(401, 'JETON_APPLE_INVALIDE', 'Connexion Apple refusée.');
    res.json(await service.connecterAvecApple(identite, prenom));
  });

  routes.post(
    '/rafraichir',
    limiteur(QUINZE_MINUTES, limites.rafraichissementParIp),
    async (req, res) => {
      const { jetonRafraichissement } = entrees(req, { corps: schemaJetonRafraichissement }).corps;
      res.json(await service.rafraichir(jetonRafraichissement));
    },
  );

  routes.post(
    '/deconnexion',
    limiteur(QUINZE_MINUTES, limites.rafraichissementParIp),
    async (req, res) => {
      const { jetonRafraichissement, jetonAppareil } = entrees(req, {
        corps: schemaDeconnexion,
      }).corps;
      await service.deconnecter(jetonRafraichissement, jetonAppareil);
      res.status(204).end();
    },
  );

  const liensIndisponibles = () =>
    new ErreurApi(503, 'EMAILS_INDISPONIBLES', 'Envoi des e-mails indisponible pour le moment.');

  routes.post(
    '/mot-de-passe-oublie',
    limiteur(UNE_HEURE, limites.motDePasseOublieParIp),
    limiteur(UNE_HEURE, limites.motDePasseOublieParCompte, { keyGenerator: cleCompte }),
    (req, res) => {
      const { email } = entrees(req, { corps: schemaMotDePasseOublie }).corps;
      if (!liensEmail) throw liensIndisponibles();
      liensEmail.demanderReinitialisation(email);
      // Même réponse, et aussitôt, que le compte existe ou non.
      res.status(202).json({
        message: 'Si un compte existe avec cet e-mail, un lien vient de lui être envoyé.',
      });
    },
  );

  routes.post('/reinitialiser', limiteur(QUINZE_MINUTES, limites.liensParIp), async (req, res) => {
    const { jeton, motDePasse } = entrees(req, { corps: schemaReinitialisation }).corps;
    if (!liensEmail) throw liensIndisponibles();
    await liensEmail.reinitialiser(jeton, motDePasse);
    res.status(204).end();
  });

  routes.post('/verifier-email', limiteur(QUINZE_MINUTES, limites.liensParIp), async (req, res) => {
    const { jeton, motDePasse } = entrees(req, { corps: schemaVerificationEmail }).corps;
    if (!liensEmail) throw liensIndisponibles();
    await liensEmail.verifierEmail(jeton, motDePasse);
    res.status(204).end();
  });

  routes.get('/moi', exigerAuthentification(jetonsAcces), async (req, res) => {
    entrees(req);
    res.json(await service.moi(utilisateurId(res)));
  });

  return routes;
}
