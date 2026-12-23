Remplacée pour Android par [App de développement](2026-12-23-app-de-developpement.md)

Décidé par l'agent (pilote auto) ; à valider par Tomicho (critère du ticket #116)

# Installer l'app sur les téléphones de l'équipe (#116)

**Problème** : faire tourner une version de développement sur les téléphones, branchée sur l'API du serveur de dev.

**Choix retenus** :

- **Expo Go, pas de version EAS pour l'instant.** L'app n'utilise que des modules inclus dans Expo Go (router, secure-store, fonts, constants). EAS exige un compte Expo (service externe à compte, interdit à l'agent), un compte Apple Developer payant pour l'iPhone, et un cycle de construction plus lent. Pas de `eas.json` : il viendra avec le premier module natif hors Expo Go ou la première distribution à des testeurs extérieurs (profils `development` avec `expo-dev-client`, `preview` en distribution interne).
- **Adresse de l'API** : `app.config.ts` la place dans `extra.urlApi`, lue par `src/config` via `expo-constants`. `APP_ENV` = `dev` (défaut, serveur via Tailscale) ou `local` ; `ALLONZY_API_URL` l'emporte pour un téléphone branché sur une API locale. Plus de valeur en dur dans le code de l'app ; environnement inconnu ou adresse absente : erreur explicite.
- **Identifiants** : `com.tmgz.allonzy` pour Android et iOS (définitifs une fois publiés dans un magasin : domaine à confirmer par Tomicho).

**Raison** : l'option gratuite, sans compte et la plus rapide pour l'équipe, réversible dès qu'un module natif l'exigera.
