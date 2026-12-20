Décidé par l'agent (pilote auto)

# Suivi des plantages (T14.5, #120)

**Problème.** Être prévenu quand l'app ou l'API plante chez un testeur, sans envoyer de donnée personnelle, et sans rien envoyer en local ni dans les tests.

**Choix retenus.**

- Outil : **Sentry**, offre gratuite, région UE (Francfort). GlitchTip auto-hébergé reste possible sans changer le code (même protocole) ; écarté pour l'instant : plusieurs conteneurs de plus à maintenir sur le serveur de développement. Comptes créés par Tomicho (`docs/infra/suivi-plantages.md`).
- **Aucun SDK** : un petit client partagé (`packages/shared/src/plantages.ts`) envoie au format « envelope » de Sentry avec `fetch`. Raisons : les testeurs utilisent Expo Go, où le SDK natif ne sert pas ; aucune dépendance ; rien n'est collecté sans qu'on l'écrive (ni utilisateur, ni requête, ni fil d'actions, ni appareil au-delà du système).
- Contenu d'un signalement : type, première ligne du message nettoyée (e-mails, jetons, mots de passe, longues chaînes masqués ; 500 caractères au plus ; code seul pour Prisma, dont les messages recopient les données), pile aux chemins relatifs au dépôt, version, environnement, et pour l'API la méthode et l'id de requête (jamais le chemin, qui peut porter un code d'invitation). Une valeur levée qui n'est pas une `Error` n'est pas envoyée.
- API : erreurs 500 et exceptions hors requête (puis arrêt, Docker relance), 30 envois par minute au plus. `PLANTAGES_DSN` refusé hors `NODE_ENV=production`.
- App : promesses rejetées non traitées (Hermes), gestionnaire global d'erreurs de React Native (l'erreur fatale part avant la fermeture, 3 s au plus) et frontière d'erreur d'Expo Router (écran « Un problème est survenu », bouton Réessayer). Coupé sans `ALLONZY_PLANTAGES_DSN`, en local (`APP_ENV=local`, `ALLONZY_API_URL`) et dans jest.

**Limites.** Un plantage natif (hors JavaScript) n'est pas vu : il faudra le SDK natif avec un build de développement. Les erreurs du temps réel (Socket.IO) rattrapées et journalisées ne sont pas signalées.
