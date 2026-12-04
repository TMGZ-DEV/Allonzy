import { CHEMIN_INVITATION, schemaCodeInvitation } from '@allonzy/shared';
import { Router } from 'express';

/** Identifiant de l'app sur iOS et Android (apps/mobile/app.json). */
export const IDENTIFIANT_APP = 'com.tmgz.allonzy';

export interface OptionsPagesInvitation {
  /** Team ID Apple (10 caractères) : sans lui, pas de fichier apple-app-site-association. */
  appleTeamId?: string | undefined;
  /** Empreintes SHA-256 des certificats de signature Android : sans elles, pas d'assetlinks.json. */
  empreintesAndroid?: readonly string[] | undefined;
}

/** Page de repli : n'affiche que le code validé (base64url), jamais une entrée brute. */
function pageRepli(code: string | null): string {
  const lienApp = code ? `allonzy:/${CHEMIN_INVITATION}/${code}` : null;
  return `<!doctype html>
<html lang="fr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>Invitation Allonzy</title>
</head>
<body style="font-family: sans-serif; max-width: 32rem; margin: 3rem auto; padding: 0 1rem; line-height: 1.5">
<h1>Rejoins ton groupe sur Allonzy</h1>
${
  lienApp
    ? `<p>On t’a invité à un voyage de groupe. Installe l’application Allonzy, puis rouvre ce lien : tu arriveras directement dans le groupe, même sans compte (tu le créeras en chemin).</p>
<p><a href="${lienApp}">J’ai déjà l’application : l’ouvrir</a></p>
<p>Le lien est valable 7 jours.</p>`
    : '<p>Ce lien d’invitation est invalide. Demande un nouveau lien à l’administrateur du groupe.</p>'
}
</body>
</html>`;
}

/**
 * Pages publiques hors de /api/v1 : page de repli des liens d'invitation (app non installée)
 * et fichiers qui associent le domaine à l'app (liens universels iOS, App Links Android).
 * Aucune n'interroge la base : ouvrir un lien ne révèle rien du groupe.
 */
export function pagesInvitation({ appleTeamId, empreintesAndroid }: OptionsPagesInvitation = {}) {
  const pages = Router();

  pages.get(`${CHEMIN_INVITATION}/:code`, (req, res) => {
    // eslint-disable-next-line no-restricted-syntax -- validé aussitôt, jamais renvoyé brut
    const code = schemaCodeInvitation.safeParse(req.params.code);
    res
      .status(code.success ? 200 : 404)
      .type('html')
      .set('Cache-Control', 'no-store')
      .send(pageRepli(code.success ? code.data : null));
  });

  if (appleTeamId) {
    const association = {
      applinks: {
        details: [
          {
            appIDs: [`${appleTeamId}.${IDENTIFIANT_APP}`],
            components: [{ '/': `${CHEMIN_INVITATION}/*` }],
          },
        ],
      },
    };
    // Servi en JSON, sans extension ni redirection (exigence d'Apple).
    pages.get('/.well-known/apple-app-site-association', (_req, res) => {
      res.json(association);
    });
  }

  if (empreintesAndroid?.length) {
    const liens = [
      {
        relation: ['delegate_permission/common.handle_all_urls'],
        target: {
          namespace: 'android_app',
          package_name: IDENTIFIANT_APP,
          sha256_cert_fingerprints: empreintesAndroid,
        },
      },
    ];
    pages.get('/.well-known/assetlinks.json', (_req, res) => {
      res.json(liens);
    });
  }

  return pages;
}
