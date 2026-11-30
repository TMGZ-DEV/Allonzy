---
name: design
description: "À charger avant tout choix d'identité visuelle ou maquette d'Allonzy (palette, typographie, iconographie, maquettes basse fidélité dans docs/design/)."
---

## Périmètre
- `docs/design/` uniquement. Jamais de code : les valeurs validées sont ensuite reportées dans les jetons du thème avec la skill `frontend`.

## Point de départ
- Aucune identité visuelle n'existe encore. Premières tâches : T12.1 et T12.2 de l'US12 (Release 0 « Fondations »).
- Les choix validés vont dans `docs/design/identite.md` (palette en hexadécimal, typographie, tailles, espacements).
- Maquettes basse fidélité : SVG simples ou schémas Markdown dans `docs/design/maquettes/`, un fichier par écran, lisibles sur GitHub.

## Règles
- Application mobile de voyage en groupe, utilisée sur téléphone par des étudiants : lisibilité d'abord, contraste WCAG AA vérifié (4,5:1 pour le texte), mode sombre prévu dès la palette.
- Polices libres de droits et disponibles avec Expo (Google Fonts par exemple).
- Valeurs directement reportables dans le thème (hexadécimal, tailles en points).
- Plugin `ui-ux-pro-max` : avant de proposer des pistes, interroger ses bases pour le domaine (voyage, application sociale de groupe, partage de dépenses) et React Native ; chaque piste cite sa palette, sa paire de polices et son style d'origine.

## Plan exigé pour
- Tout choix d'identité visuelle : 2 ou 3 pistes, Tomicho choisit.

## À définir
- Logo et nom affiché de l'application : à proposer, choix de Tomicho et du groupe.
