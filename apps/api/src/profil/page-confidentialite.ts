// Page publique de la politique de confidentialité (T15.7), servie hors de /api/v1 : son adresse
// est donnée aux stores. Même texte que l'écran de l'app (POLITIQUE_CONFIDENTIALITE).
import { CHEMIN_CONFIDENTIALITE, POLITIQUE_CONFIDENTIALITE } from '@allonzy/shared';
import { Router } from 'express';

function echapper(texte: string): string {
  return texte
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** Page HTML statique, calculée une fois. */
function pageHtml(): string {
  const { misAJourLe, sections } = POLITIQUE_CONFIDENTIALITE;
  const corps = sections
    .map(
      ({ titre, paragraphes }) =>
        `<h2>${echapper(titre)}</h2>\n${paragraphes.map((p) => `<p>${echapper(p)}</p>`).join('\n')}`,
    )
    .join('\n');
  return `<!doctype html>
<html lang="fr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Politique de confidentialité – Allonzy</title>
</head>
<body style="font-family: sans-serif; max-width: 40rem; margin: 3rem auto; padding: 0 1rem; line-height: 1.5">
<h1>Politique de confidentialité</h1>
<p><em>Mise à jour le ${echapper(misAJourLe)}.</em></p>
${corps}
</body>
</html>`;
}

export function pageConfidentialite(): Router {
  const html = pageHtml();
  const routes = Router();
  routes.get(CHEMIN_CONFIDENTIALITE, (_req, res) => {
    res.type('html').set('Cache-Control', 'public, max-age=3600').send(html);
  });
  return routes;
}
