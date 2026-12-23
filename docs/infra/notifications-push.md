# Notifications push

L'API envoie les notifications par le service **Expo Push** (`apps/api/src/notifications/`) ; l'app obtient le jeton du téléphone avec `expo-notifications` et l'envoie à `PUT /api/v1/notifications/appareil`. Rien ne marche dans Expo Go ni dans un simulateur : il faut un build EAS sur un vrai téléphone.

## Mise en place (une fois, par Tomicho)
1. `projectId` : `npx eas-cli init` dans `apps/mobile` (même étape que `docs/infra/mises-a-jour-app.md`), qui écrit `extra.eas.projectId` dans `app.json`. Le committer. Sans lui, l'app ne demande aucun jeton.
2. iOS : `npx eas-cli credentials` → clé APNs (Push Notifications) créée avec le compte Apple Developer.
3. Android : projet Firebase, fichier `google-services.json` (hors du dépôt, en variable EAS de type fichier nommée `GOOGLE_SERVICES_JSON`, lue par `app.config.ts`) et clé de compte de service FCM V1 envoyée par `npx eas-cli credentials`.
4. Reconstruire (`npx eas-cli build --profile preview --platform all`) : `expo-notifications` est natif.
5. Facultatif : « Enhanced Security for Push Notifications » dans le compte Expo, puis un jeton d'accès Expo à ajouter à l'envoyeur (non géré aujourd'hui).

## Vérifier
Application fermée, faire écrire un message par un autre membre du groupe : « Nouveau message » s'affiche (au plus une fois par 30 s et par groupe), jamais chez l'auteur. Ajouter une dépense : ses autres participants, et eux seuls, reçoivent son titre, son montant et leur part. Ouvrir un groupe dans l'app : la question du système apparaît une fois. La table `AppareilNotification` reçoit le jeton ; il disparaît à la déconnexion. L'onglet Plus du groupe coupe ou rallume ses notifications (`Membre.notificationsCoupees`).
