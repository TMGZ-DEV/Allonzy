// Pages publiques de la politique de confidentialité (T15.7) et des conditions d'utilisation
// (T15.8), servies hors de /api/v1 : leurs adresses sont données aux stores. Mêmes textes que
// les écrans de l'app (POLITIQUE_CONFIDENTIALITE, CONDITIONS_UTILISATION).
import {
  CHEMIN_CONDITIONS,
  CHEMIN_CONFIDENTIALITE,
  CONDITIONS_UTILISATION,
  POLITIQUE_CONFIDENTIALITE,
  type SectionPolitique,
} from '@allonzy/shared';
import { Router } from 'express';

interface DocumentLegal {
  misAJourLe: string;
  sections: readonly SectionPolitique[];
}

function echapper(texte: string): string {
  return texte
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** Page HTML statique, calculée une fois. */
function pageHtml(titre: string, { misAJourLe, sections }: DocumentLegal): string {
  const corps = sections
    .map(
      ({ titre: titreSection, paragraphes }) =>
        `<h2>${echapper(titreSection)}</h2>\n${paragraphes.map((p) => `<p>${echapper(p)}</p>`).join('\n')}`,
    )
    .join('\n');
  return `<!doctype html>
<html lang="fr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${echapper(titre)} – Allonzy</title>
</head>
<body style="font-family: sans-serif; max-width: 40rem; margin: 3rem auto; padding: 0 1rem; line-height: 1.5">
<h1>${echapper(titre)}</h1>
<p><em>Mise à jour le ${echapper(misAJourLe)}.</em></p>
${corps}
</body>
</html>`;
}

export function pagesLegales(): Router {
  const routes = Router();
  const pages: [string, string][] = [
    [CHEMIN_CONFIDENTIALITE, pageHtml('Politique de confidentialité', POLITIQUE_CONFIDENTIALITE)],
    [CHEMIN_CONDITIONS, pageHtml('Conditions d’utilisation', CONDITIONS_UTILISATION)],
  ];
  for (const [chemin, html] of pages) {
    routes.get(chemin, (_req, res) => {
      res.type('html').set('Cache-Control', 'public, max-age=3600').send(html);
    });
  }
  return routes;
}
