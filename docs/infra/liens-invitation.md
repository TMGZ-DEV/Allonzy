# Liens d'invitation : hébergement des fichiers d'association

Un lien `https://<hôte>/invitation/<code>` ouvre l'app si elle est installée (liens universels iOS, App Links Android), sinon la page de repli. L'API sert les trois adresses : page `/invitation/<code>`, `/.well-known/apple-app-site-association` et `/.well-known/assetlinks.json` (code : `apps/api/src/invitations/pages.ts`).

## Variables
- API (`apps/api/.env`) : `URL_LIENS=https://<hôte>` (adresse des liens générés), `APPLE_TEAM_ID` (Team ID du compte Apple Developer), `ANDROID_EMPREINTES_SHA256` (empreintes des certificats de signature, Play Console > Intégrité de l'app, ou `eas credentials`). Sans les deux dernières, le fichier correspondant n'est pas servi (404).
- App (build natif) : `ALLONZY_LIENS_HOTE=<hôte>` ajoute `associatedDomains` (iOS) et le filtre d'intention `autoVerify` (Android) dans `app.config.ts`.

## Exigences d'Apple et de Google
- HTTPS sur le port 443, certificat valide, sans redirection ni authentification : Apple lit le fichier par son CDN, Google par ses robots, tous deux depuis Internet.
- `apple-app-site-association` servi sans extension, en `application/json`.
- Les deux fichiers doivent être joignables à la racine de l'hôte : un proxy inverse devant l'API transmet `/invitation/*` et `/.well-known/*` à l'API.

## État actuel
- Serveur de développement : l'API n'est joignable que par Tailscale, sur le port 8445 ; Apple et Google ne peuvent pas vérifier le domaine. Sans `URL_LIENS`, l'API génère des liens `allonzy://invitation/<code>`, qui ouvrent un build de l'app ; dans Expo Go, ouvrir `exp://<adresse de Metro>/--/invitation/<code>`.
- Les liens universels seront activés avec l'environnement de production (#132, domaine public) et le premier build natif (#133, compte Apple Developer).
