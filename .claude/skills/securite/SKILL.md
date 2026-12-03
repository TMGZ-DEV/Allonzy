---
name: securite
description: "À charger avant de toucher l'authentification, le contrôle d'accès, les entrées de l'API, Socket.IO, les photos, les secrets, les dépendances ou l'exposition du serveur d'Allonzy ; liste de vérification lue aussi par le sous-agent securite."
---

## Usage
- L'agent principal la suit en codant ; le sous-agent `securite` relit le diff avec elle.
- Ne vérifier que les points touchés par le ticket. Chaque point manqué devient un constat avec sa gravité indicative.
- Un constat critique bloque la PR jusqu'à correction. Un compromis sécurité / fonctionnalité est décrit à Tomicho, jamais tranché par l'agent.
- Pas de test d'intrusion contre un service réel.

## Liste de vérification

**Authentification (JWT + bcrypt)**
- [critique] Mot de passe haché avec bcrypt (coût 12 ou plus) ou argon2id, jamais en clair, jamais chiffré de façon réversible, jamais dans un log.
- [critique] Algorithme du JWT imposé à la vérification (`algorithms: ['HS256']` ou équivalent) : un jeton `alg: none` ou d'un autre algorithme est refusé.
- [critique] Secret du JWT dans une variable d'environnement, long (32 octets aléatoires ou plus), différent entre développement et production.
- [important] Jeton d'accès court (15 min environ) et jeton de renouvellement révocable (stocké haché en base, invalidé à la déconnexion et au changement de mot de passe).
- [important] Connexion : même message d'erreur que l'e-mail existe ou non, limitation des tentatives par IP et par compte.

**Contrôle d'accès (le risque principal d'une app de groupe)**
- [critique] Chaque route qui reçoit un identifiant (voyage, groupe, dépense, message, photo) vérifie que l'utilisateur connecté est **membre actif** de ce voyage (`leftAt` nul). Une simple connexion ne suffit pas.
- [critique] Requêtes Prisma filtrées par le membre dans le `where` (ex. `where: { id, trip: { members: { some: { userId } } } }`), pas un `findUnique` suivi d'aucun contrôle.
- [critique] Pas d'affectation de masse : le corps de la requête passe par un schéma Zod strict ; jamais de `data: req.body` direct (un utilisateur ne doit pas pouvoir s'attribuer un rôle ou changer le `payerId` d'une dépense d'autrui).
- [important] Actions réservées à l'organisateur (exclure un membre, supprimer le voyage) vérifiées côté serveur, pas seulement masquées dans l'interface.

**Entrées et réponses de l'API (Express)**
- [critique] Toute entrée (corps, paramètres, requête, événements Socket.IO) validée par Zod depuis `packages/shared/` ; montants en centimes entiers, dates et codes pays au bon format.
- [critique] Aucune requête SQL brute construite par concaténation (`$queryRawUnsafe` interdit ; `$queryRaw` avec gabarit uniquement).
- [important] Réponses sans champ sensible : jamais de `passwordHash`, de jeton ou d'e-mail d'un autre membre si ce n'est pas nécessaire (`select` explicite).
- [important] Erreurs génériques en production (pas de trace de pile ni de message Prisma renvoyés au client).
- [important] `helmet`, CORS limité aux origines connues (pas de `*` avec identifiants), taille maximale du corps de requête, limitation de débit sur les routes sensibles.

**Temps réel (Socket.IO)**
- [critique] Le JWT est vérifié à la connexion (`io.use`) ; une connexion sans jeton valide est refusée.
- [critique] Rejoindre le salon d'un voyage vérifie l'appartenance au voyage ; un membre exclu est retiré de ses salons.
- [important] Chaque événement reçu est validé (Zod) et limité en débit ; le serveur ne fait jamais confiance à l'expéditeur annoncé dans le message.

**Photos (Garage, S3)**
- [critique] Buckets privés ; accès par URL présignées à durée courte (quelques minutes), générées seulement après contrôle d'appartenance au voyage.
- [important] Type vérifié sur le contenu réel (pas seulement l'extension ou le `Content-Type` envoyé), taille maximale, nom de fichier généré par le serveur (jamais celui du client) ; métadonnées EXIF (position GPS) retirées.
- [important] Clés d'accès Garage dédiées à l'API, droits limités au bucket de l'application.

**Application mobile (Expo / React Native)**
- [critique] Jetons stockés avec `expo-secure-store`, jamais dans `AsyncStorage` ni en clair.
- [critique] Aucun secret dans le code mobile ni dans les variables `EXPO_PUBLIC_*` : tout ce qui est embarqué dans l'app est public.
- [important] Appels à l'API en HTTPS uniquement en production ; liens profonds (invitation à un voyage) validés côté serveur, jamais considérés comme une preuve d'accès.
- [mineur] Pas de données personnelles ni de jetons dans `console.log` ; outils de débogage désactivés dans les builds de production.

**Secrets, dépendances et serveur**
- [critique] Aucun secret dans le dépôt (`.env` ignoré par Git, `.env.example` sans valeurs réelles) ; un secret commis par erreur est considéré comme compromis : à changer, pas seulement à retirer.
- [critique] Le serveur de développement n'expose aucun port sur Internet (accès par Tailscale, ports liés à 127.0.0.1) : toute proposition qui ouvre un port ou un routeur est un constat critique. Voir `docs/infra/serveur-de-developpement.md`.
- [important] `npm audit --omit=dev` sans vulnérabilité haute ou critique ; nouvelle dépendance justifiée, maintenue et populaire, versions verrouillées par le fichier de verrouillage.
- [important] Workflows GitHub Actions : permissions minimales, secrets jamais affichés dans les journaux.

**Données personnelles (RGPD)**
- [important] Suppression de compte : données personnelles anonymisées, dépenses partagées conservées pour les autres membres.
- [mineur] Ne collecter que ce qui sert une fonctionnalité du backlog.

## À définir
- Durée de vie des jetons et stratégie de renouvellement : à proposer au premier ticket d'authentification.
