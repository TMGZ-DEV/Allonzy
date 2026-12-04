# Connexion Google

## Identifiants (console Google Cloud, hors du dépôt)
Créer dans un projet Google Cloud (écran de consentement OAuth renseigné) trois identifiants clients OAuth : iOS (bundle `com.tmgz.allonzy`), Android (package `com.tmgz.allonzy` et empreinte SHA-1 du certificat de signature) et web (pour Expo Web, origine autorisée de l'app web).

## Variables
- API (`apps/api/.env`) : `GOOGLE_CLIENT_IDS=<ios>,<android>,<web>` ; ce sont les audiences admises du jeton d'identité. Absente : `POST /auth/google` répond 503.
- App (au lancement d'Expo ou au build) : `ALLONZY_GOOGLE_IOS_CLIENT_ID`, `ALLONZY_GOOGLE_ANDROID_CLIENT_ID`, `ALLONZY_GOOGLE_WEB_CLIENT_ID`. Le bouton « Continuer avec Google » n'apparaît que si l'identifiant de la plateforme est fourni. L'identifiant iOS ajoute aussi son schéma de retour (`com.googleusercontent.apps.…`) aux schémas de l'app.

## Limites
- Expo Go ne peut pas recevoir le retour de Google (schéma et package d'Expo Go, pas les nôtres) : sur téléphone, il faut un build natif (#133). Expo Web fonctionne avec l'identifiant web.
- Un e-mail déjà utilisé par un compte e-mail est refusé (409 `COMPTE_EXISTANT`) : la fusion des comptes relève de #124.
