Décidé par l'agent (pilote auto)

# Temps réel avec Socket.IO (#84)

**Problème** : brancher Socket.IO sur l'API, authentifier la connexion et réserver le salon d'un groupe à ses membres.

**Choix retenu**

- Socket.IO partage le port de l'API, chemin `/api/v1/temps-reel` (même proxy que l'API HTTP).
- Handshake : `auth: { jeton }` avec le jeton d'accès (mêmes contrôles que `Authorization`), refus `NON_AUTHENTIFIE` sinon ; la connexion est coupée à l'expiration du jeton, le client se reconnecte avec un jeton renouvelé.
- Salons rejoints explicitement (`groupe:rejoindre` / `groupe:quitter`, accusé `{ ok }`), après contrôle de l'adhésion active (même requête que `exigerMembre`). Chaque connexion est aussi dans un salon personnel, qui permet `retirerDuGroupe` (exclusion, départ).
- Entrées validées par Zod (`packages/shared`), messages de 100 ko au plus, 30 événements par 10 s et par connexion, origines web non listées refusées comme pour l'API HTTP.

**Raison** : adhésion vérifiée au moment où l'on rejoint, sans tout charger à la connexion ; un groupe créé ou rejoint après la connexion se rejoint sans reconnexion. Coupure à l'expiration : choix le plus sûr, un compte révoqué ne garde pas une connexion ouverte au-delà de 15 min.
