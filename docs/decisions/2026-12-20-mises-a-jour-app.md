Décidé par l'agent (pilote auto)

# Mises à jour à distance et mise à jour obligatoire (T16.3)

**Problème** : corriger l'app sans repasser par les stores, sans jamais envoyer une mise à jour incompatible, et pouvoir forcer une nouvelle version.

**Choix retenus**

- EAS Update (`expo-updates`), `runtimeVersion` en `policy: appVersion` : simple et sûr, la version native décide seule de la compatibilité (pas d'empreinte calculée, qui demanderait un build pour la connaître). Contrepartie : tout changement natif impose d'augmenter `version`.
- `eas.json` : profils `dev`, `preview`, `production`, un canal chacun ; `production` vise `APP_ENV=production`, absent d'`URLS_API` tant que T16.1 n'est pas fait, pour échouer plutôt que livrer une app branchée sur l'API de développement.
- Mise à jour obligatoire par en-tête `X-Allonzy-Version` sur chaque requête et 426 `MISE_A_JOUR_REQUISE` (comme `CONDITIONS_A_ACCEPTER`), plutôt qu'une route à interroger au démarrage : l'API l'impose même si l'app reste ouverte. Sans en-tête ou valeur illisible, la requête passe (navigateur, supervision, apps d'avant ce ticket, qui ne peuvent de toute façon pas être bloquées).
- La version envoyée vient d'`app.json`, comme celle de l'écran d'accueil.

**Non fait par l'agent** (compte Expo interdit) : `projectId` et `updates.url`, et l'essai réel du retour arrière ; procédure dans `docs/infra/mises-a-jour-app.md`. Socket.IO ne vérifie pas la version : la première requête REST bloque l'app.
