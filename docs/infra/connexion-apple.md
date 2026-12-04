# Connexion Apple

## Prérequis (compte Apple Developer, à valider par Tomicho)
Activer « Sign in with Apple » sur l'identifiant d'app `com.tmgz.allonzy`, puis créer une clé « Sign in with Apple » (fichier `.p8`, téléchargeable une seule fois, à garder hors du dépôt).

## Variables
- API (`apps/api/.env`) : `APPLE_CLIENT_IDS=com.tmgz.allonzy` (ajouter `host.exp.Exponent` pour tester dans Expo Go, refusé en production : toute app d'Expo Go partage cette audience) ; absente : `POST /auth/apple` répond 503.
- Révocation à la suppression du compte : `APPLE_TEAM_ID`, `APPLE_CLE_ID` (identifiant de la clé) et `APPLE_CLE_PRIVEE` (contenu du `.p8`, retours à la ligne écrits `\n`). Secret : jamais dans le dépôt.
- App : rien à configurer ; `ios.usesAppleSignIn` et le plugin `expo-apple-authentication` sont dans `app.json`.

## Limites
- Bouton affiché sur iOS seulement (iPhone qui le permet). Sur Expo Go, le jeton a pour audience `host.exp.Exponent`.
- Prénom : gardé par le bouton jusqu'à une connexion réussie ; perdu si l'app est fermée avant (Apple ne le redonne pas).
- Un e-mail déjà utilisé par un autre compte est refusé (409 `COMPTE_EXISTANT`) : fusion dans #124.
