// Pages web ouvertes depuis les liens des e-mails (T15.6) : choisir un nouveau mot de passe,
// confirmer son adresse. Servies par l'API hors de /api/v1 : elles marchent sans l'app installée.
// Un bouton (POST) consomme le lien : un scanner de messagerie qui ouvre l'URL ne le grille pas.
import { schemaJetonEmail, schemaMotDePasse } from '@allonzy/shared';
import express, { type Response, Router } from 'express';

import { ErreurApi } from '../erreurs';
import { CHEMIN_MOT_DE_PASSE, CHEMIN_VERIFICATION, type ServiceLiensEmail } from './liens-email';
import { limiteur, QUINZE_MINUTES } from './routes';

function echapper(texte: string): string {
  return texte
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function page(res: Response, statut: number, titre: string, corps: string): void {
  res.status(statut).type('html').set('Cache-Control', 'no-store').send(`<!doctype html>
<html lang="fr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>${echapper(titre)} – Allonzy</title>
</head>
<body style="font-family: sans-serif; max-width: 32rem; margin: 3rem auto; padding: 0 1rem; line-height: 1.5">
<h1>${echapper(titre)}</h1>
${corps}
</body>
</html>`);
}

const MESSAGE_LIEN_INVALIDE =
  '<p>Ce lien est invalide, a expiré ou a déjà servi. Demande un nouveau lien depuis l’application.</p>';

/** Formulaire du nouveau mot de passe ; le jeton (déjà validé, base64url) voyage en champ caché. */
function formulaireMotDePasse(jeton: string, erreur?: string): string {
  return `${erreur ? `<p role="alert"><strong>${echapper(erreur)}</strong></p>` : ''}
<form method="post" action="${CHEMIN_MOT_DE_PASSE}">
<input type="hidden" name="jeton" value="${echapper(jeton)}">
<p><label>Nouveau mot de passe<br><input type="password" name="motDePasse" autocomplete="new-password" required minlength="10"></label></p>
<p><label>Confirme-le<br><input type="password" name="confirmation" autocomplete="new-password" required minlength="10"></label></p>
<p><button type="submit">Changer mon mot de passe</button></p>
</form>
<p>Tes appareils connectés seront déconnectés.</p>`;
}

const TITRE_VERIFICATION = 'Confirme ton adresse e-mail';

/** Confirmation de l'adresse : le mot de passe du compte prouve que c'est bien son titulaire. */
function formulaireVerification(jeton: string, erreur?: string): string {
  return `${erreur ? `<p role="alert"><strong>${echapper(erreur)}</strong></p>` : ''}
<p>Pour confirmer que ce compte est bien le tien, saisis son mot de passe.</p>
<form method="post" action="${CHEMIN_VERIFICATION}">
<input type="hidden" name="jeton" value="${echapper(jeton)}">
<p><label>Mot de passe<br><input type="password" name="motDePasse" autocomplete="current-password" required></label></p>
<p><button type="submit">Confirmer mon adresse</button></p>
</form>
<p>Tu n’as pas créé ce compte ? Ne confirme rien : utilise « Mot de passe oublié » dans l’application pour le reprendre.</p>`;
}

function champ(corps: unknown, nom: string): unknown {
  return typeof corps === 'object' && corps !== null
    ? (corps as Record<string, unknown>)[nom]
    : undefined;
}

export function pagesCompte(liens: ServiceLiensEmail, liensParIp: number): Router {
  const pages = Router();
  const formulaire = express.urlencoded({ extended: false, limit: '2kb', parameterLimit: 5 });
  const limite = limiteur(QUINZE_MINUTES, liensParIp);

  pages.get(CHEMIN_MOT_DE_PASSE, limite, async (req, res) => {
    // eslint-disable-next-line no-restricted-syntax -- validé aussitôt, jamais renvoyé brut
    const jeton = schemaJetonEmail.safeParse(req.query.jeton);
    if (!jeton.success || !(await liens.estValable(jeton.data, 'REINITIALISATION_MOT_DE_PASSE'))) {
      page(res, 404, 'Lien invalide', MESSAGE_LIEN_INVALIDE);
      return;
    }
    page(res, 200, 'Choisis un nouveau mot de passe', formulaireMotDePasse(jeton.data));
  });

  pages.post(CHEMIN_MOT_DE_PASSE, limite, formulaire, async (req, res) => {
    // eslint-disable-next-line no-restricted-syntax -- champs validés un à un ci-dessous
    const corps: unknown = req.body;
    const jeton = schemaJetonEmail.safeParse(champ(corps, 'jeton'));
    if (!jeton.success) {
      page(res, 400, 'Lien invalide', MESSAGE_LIEN_INVALIDE);
      return;
    }
    const motDePasse = schemaMotDePasse.safeParse(champ(corps, 'motDePasse'));
    const titre = 'Choisis un nouveau mot de passe';
    if (!motDePasse.success) {
      const message = motDePasse.error.issues[0]?.message ?? 'Mot de passe invalide';
      page(res, 400, titre, formulaireMotDePasse(jeton.data, message));
      return;
    }
    if (champ(corps, 'confirmation') !== motDePasse.data) {
      const message = 'Les deux mots de passe sont différents.';
      page(res, 400, titre, formulaireMotDePasse(jeton.data, message));
      return;
    }
    try {
      await liens.reinitialiser(jeton.data, motDePasse.data);
    } catch (err) {
      if (err instanceof ErreurApi && err.code === 'LIEN_INVALIDE') {
        page(res, 400, 'Lien invalide', MESSAGE_LIEN_INVALIDE);
        return;
      }
      throw err;
    }
    page(
      res,
      200,
      'Mot de passe changé',
      '<p>C’est fait. Retourne dans l’application et connecte-toi avec ton nouveau mot de passe.</p>',
    );
  });

  pages.get(CHEMIN_VERIFICATION, limite, async (req, res) => {
    // eslint-disable-next-line no-restricted-syntax -- validé aussitôt, jamais renvoyé brut
    const jeton = schemaJetonEmail.safeParse(req.query.jeton);
    if (!jeton.success || !(await liens.estValable(jeton.data, 'VERIFICATION_EMAIL'))) {
      page(res, 404, 'Lien invalide', MESSAGE_LIEN_INVALIDE);
      return;
    }
    page(res, 200, TITRE_VERIFICATION, formulaireVerification(jeton.data));
  });

  pages.post(CHEMIN_VERIFICATION, limite, formulaire, async (req, res) => {
    // eslint-disable-next-line no-restricted-syntax -- champs validés un à un ci-dessous
    const corps: unknown = req.body;
    const jeton = schemaJetonEmail.safeParse(champ(corps, 'jeton'));
    const motDePasse = champ(corps, 'motDePasse');
    if (!jeton.success) {
      page(res, 400, 'Lien invalide', MESSAGE_LIEN_INVALIDE);
      return;
    }
    if (typeof motDePasse !== 'string' || !motDePasse || motDePasse.length > 200) {
      const message = 'Mot de passe requis.';
      page(res, 400, TITRE_VERIFICATION, formulaireVerification(jeton.data, message));
      return;
    }
    try {
      await liens.verifierEmail(jeton.data, motDePasse);
    } catch (err) {
      if (err instanceof ErreurApi && err.code === 'MOT_DE_PASSE_INCORRECT') {
        page(res, 400, TITRE_VERIFICATION, formulaireVerification(jeton.data, err.message));
        return;
      }
      if (err instanceof ErreurApi && err.code === 'LIEN_INVALIDE') {
        page(res, 400, 'Lien invalide', MESSAGE_LIEN_INVALIDE);
        return;
      }
      throw err;
    }
    page(res, 200, 'Adresse confirmée', '<p>Merci, ton adresse e-mail est confirmée.</p>');
  });

  return pages;
}
