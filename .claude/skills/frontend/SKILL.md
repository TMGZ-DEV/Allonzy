---
name: frontend
description: "À charger avant de modifier apps/mobile/ : écrans, composants, thème, navigation et appels à l'API de l'application mobile Allonzy (React Native + Expo)."
---

## Périmètre
- `apps/mobile/` et ses tests.

## Point de départ
- Socle posé par #73 : `apps/mobile/src/App.tsx` et `App.test.tsx`.
- Choix visuels validés : `docs/design/identite.md` (palette claire et sombre, Nunito + DM Sans, espacements, rayons, icônes Lucide). Le premier ticket d'interface crée le module de thème qui reprend ces valeurs ; les suivants l'importent.

## Règles
- Stack : React Native + Expo + TypeScript.
- Les types échangés avec l'API viennent de `packages/shared/`, jamais redéfinis à la main. S'il en manque un, l'ajouter d'abord côté back (skill `backend`).
- Toute donnée serveur passe par un module d'appel à l'API ; un écran n'appelle jamais `fetch` ni Socket.IO directement.
- Aucun choix visuel improvisé : couleurs, polices et tailles viennent de `docs/design/`, traduites en jetons du thème. Valeur manquante : la signaler à Tomicho.
- Plugin `ponytail`, mode `full` : avant d'écrire, vérifier si le code, Expo ou une dépendance installée couvrent déjà le besoin ; lancer `/ponytail-review` sur le diff avant la relecture. Raccourcis assumés marqués `shortcut:` en commentaire.
- Dans le compte rendu : un scénario de test manuel sur Expo Go.

## Plan exigé pour
- Un changement de navigation.
- Un changement des jetons du thème.

## Tests
- `npm run check` à la racine.
- Les appels à l'API sont simulés dans les tests.

## À définir
- Bibliothèque de navigation et de gestion d'état : à proposer dans un plan au premier ticket qui en a besoin.
