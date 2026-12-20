# Mises à jour de l'app

Deux moyens : **EAS Update** corrige le JavaScript sans repasser par les stores ; la **mise à jour obligatoire** force l'installation d'une nouvelle version native depuis les stores.

## EAS Update
- Canaux : un par environnement, fixé par le profil de construction de `apps/mobile/eas.json` : `dev` et `preview` (API du serveur de développement), `production` (API de production, à ajouter dans `URLS_API` d'`app.config.ts` avec T16.1 : en attendant, le profil `production` refuse de construire).
- Version d'exécution : `runtimeVersion` suit `version` d'`app.json` (`policy: appVersion`). Une mise à jour ne va qu'aux apps de la même version native. Tout changement natif (nouveau module natif, permission, plugin, SDK Expo) impose d'augmenter `version` (toujours au format `x.y.z`, sans suffixe) puis de reconstruire et republier sur les stores.

### Mise en place (une fois, par Tomicho)
1. Créer le compte Expo avec la double authentification (il peut pousser du code sur tous les téléphones ; signature des mises à jour, `codeSigningCertificate`, à envisager avant la production), puis dans `apps/mobile` : `npx eas-cli login`, `npx eas-cli init` (écrit `extra.eas.projectId`) et `npx eas-cli update:configure` (écrit `updates.url`). Committer les deux.
2. Construire chaque profil : `npx eas-cli build --profile preview --platform all`.

### Publier une correction
`APP_ENV=dev npx eas-cli update --channel preview --message "<ce qui est corrigé>"` ; vérifier sur un téléphone de test, puis `APP_ENV=production npx eas-cli update --channel production --message "…"`. **Toujours donner `APP_ENV`** : `eas update` ignore le bloc `env` d'`eas.json` et, sans lui, l'adresse de l'API publiée serait celle du développement. L'app télécharge la mise à jour au lancement et l'applique au lancement suivant.

### Revenir à la version précédente
- `npx eas-cli update:republish --channel production` : choisir le groupe de mise à jour précédent ; il redevient le plus récent.
- Ou `npx eas-cli update:roll-back-to-embedded --channel production` : retour au code embarqué dans le build des stores.
- À tester une fois sur `preview` avant la première publication en production : publier une mise à jour visible, revenir en arrière, vérifier au second lancement.

## Mise à jour obligatoire
L'app envoie sa version (`X-Allonzy-Version`) à chaque requête. Avec `APP_VERSION_MINIMALE=<x.y.z>` dans `apps/api/.env`, l'API répond 426 `MISE_A_JOUR_REQUISE` à toute app plus ancienne, qui n'affiche plus que « Mise à jour nécessaire ». Ne l'augmenter qu'une fois la nouvelle version publiée sur les deux stores. Les requêtes sans en-tête (navigateur, supervision) passent : c'est un confort, pas un contrôle d'accès ; une faille se corrige dans l'API elle-même.
