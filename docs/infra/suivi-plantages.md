# Suivi des plantages

L'API (erreurs 500, exceptions non rattrapées) et l'app (erreurs JavaScript, promesses rejetées non traitées, écrans qui plantent) signalent leurs plantages à **Sentry**, sans SDK ni donnée personnelle. Choix : [fiche de décision](../decisions/2026-12-05-suivi-plantages.md). Code : `packages/shared/src/plantages.ts`, `apps/api/src/plantages.ts`, `apps/mobile/src/plantages.ts`.

## Ce qui part
Type et première ligne du message de l'erreur (e-mails, jetons, mots de passe et longues chaînes masqués ; code seul pour Prisma), pile d'appels (chemins relatifs au dépôt), version (`allonzy-api@…`, `allonzy-mobile@…`), environnement ; pour l'API la méthode HTTP et l'id de requête (à rapprocher du journal), pour l'app le système du téléphone et si l'erreur est fatale. L'API envoie 30 signalements par minute au plus. Jamais l'utilisateur, le corps ou le chemin d'une requête, ni le contenu d'un message.

## Où c'est coupé
- Local et tests : l'API refuse `PLANTAGES_DSN` hors `NODE_ENV=production` ; l'app ne signale rien sans `ALLONZY_PLANTAGES_DSN`, avec `APP_ENV=local` ou `ALLONZY_API_URL`, ni sous jest.
- Sans DSN, rien ne part (cas par défaut).

## Mise en service (à faire par Tomicho, compte hors du dépôt)
1. Créer un compte Sentry (offre gratuite « Developer ») en choisissant la **région UE** (`de.sentry.io`).
2. Créer deux projets : `allonzy-api` (plateforme Node.js) et `allonzy-mobile` (React Native).
3. Dans chaque projet, Settings > Security & Privacy : cocher **Prevent Storing of IP Addresses** et laisser **Data Scrubber** actif.
4. Dans Settings > Alerts, garder l'alerte par e-mail « nouveau problème » (créée par défaut).
5. API : dans `serveur/.env` du serveur de développement, `PLANTAGES_DSN=<DSN du projet allonzy-api>` et `PLANTAGES_ENVIRONNEMENT=dev`, puis relancer le service `api`.
6. App : chaque membre de l'équipe met `ALLONZY_PLANTAGES_DSN=<DSN du projet allonzy-mobile>` dans `apps/mobile/.env` (ignoré par Git), lu par `app.config.ts` au lancement d'Expo.

Le DSN n'est pas un secret (il ne permet que d'envoyer) mais reste hors du dépôt pour éviter les envois parasites.

## Vérifier
- API : aucune route ne plante exprès ; au premier plantage réel, l'id de requête du journal de l'API se retrouve dans l'étiquette `idRequete` du problème.
- App : dans Expo Go (environnement `dev`), une erreur non rattrapée apparaît dans le projet `allonzy-mobile` en moins d'une minute.

## Passer à GlitchTip
GlitchTip (auto-hébergé) comprend le même protocole : remplacer les DSN suffit.
