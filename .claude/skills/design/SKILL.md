---
name: design
description: "À charger avant tout choix d'identité visuelle ou maquette d'Allonzy (palette, typographie, iconographie, maquettes basse fidélité dans docs/design/)."
---

## Périmètre
- `docs/design/` uniquement. Jamais de code : les valeurs validées sont ensuite reportées dans les jetons du thème avec la skill `frontend`.

## Point de départ
- Identité posée par #98 (piste « Ciel et sentier ») : `docs/design/identite.md` (style, palette claire et sombre avec contrastes vérifiés, typographie Nunito + DM Sans, espacements, rayons), `logotype.svg`, `icone.svg`. Décision : `docs/decisions/2026-12-03-identite-visuelle.md`.
- Tout nouvel écran ou composant réutilise ces valeurs ; une valeur nouvelle s'ajoute d'abord à `identite.md`, contraste vérifié.
- Maquettes basse fidélité : SVG simples ou schémas Markdown dans `docs/design/maquettes/`, un fichier par écran, lisibles sur GitHub.

## Règles
- Application mobile de voyage en groupe, utilisée sur téléphone par des étudiants : lisibilité d'abord, contraste WCAG AA vérifié (4,5:1 pour le texte), mode sombre prévu dès la palette.
- Polices libres de droits et disponibles avec Expo (Google Fonts par exemple).
- Valeurs directement reportables dans le thème (hexadécimal, tailles en points).
- Plugin `ui-ux-pro-max` : avant de proposer des pistes, interroger ses bases pour le domaine (voyage, application sociale de groupe, partage de dépenses) et React Native ; chaque piste cite sa palette, sa paire de polices et son style d'origine.

## Plan exigé pour
- Tout changement de l'identité (palette, polices, logotype) : 2 ou 3 pistes, Tomicho choisit.
- Une maquette d'écran qui introduit un nouveau motif d'interface (navigation, feuille, liste complexe).

## À définir
- Nom affiché définitif de l'application : à confirmer par Tomicho et le groupe.
