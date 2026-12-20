Décidé par l'agent (pilote auto) ; accès validé par Tomicho le 2026-12-04 (dans le fil Palantír)

# Déploiement de l'API sur le serveur de développement (#86)

**Problème** : faire tourner l'API sur le serveur pour tester l'app sur téléphone, sans ouvrir de port sur Internet.

**Choix retenus** (accès « Tailscale seul » validé ; une exposition publique sur Internet viendra plus tard, hors de ce ticket) :

- **Accès : Tailscale seulement.** `tailscale serve` publie l'API en HTTPS sur `https://allonzy-server.tail2cdbdb.ts.net:8445` (certificat Let's Encrypt, tailnet uniquement, pas de Funnel). En place et vérifié le 2026-12-04 (200 sur `/api/v1/health`). Le port 443 est déjà pris par un autre service. Tout appareil du tailnet (y compris partagé) y accède ; une ACL Tailscale restreindrait si besoin. Un tunnel public ne sera proposé que pour des testeurs extérieurs.
- **TLS** : du téléphone à `tailscaled` sur le serveur ; ensuite HTTP sur `127.0.0.1:3000` sans sortir de la machine. `TRUST_PROXY=1` : `tailscale serve` ajoute l'IP du client à `X-Forwarded-For` (non vérifié : l'API ne journalise pas `req.ip`).
- **Base dédiée `allonzy_api`** : la base `allonzy` contient déjà une table de test (`test_solidite`) que Prisma refuse ; plutôt que de la supprimer, l'API a sa base, ajoutée à `backup.sh`.
- **Image** : Node 22, dépendances de l'API seules, `tsx` à l'exécution (pas de compilation pour l'instant), utilisateur `node`, migrations `prisma migrate deploy` à chaque démarrage, `HEALTHCHECK` sur `/api/v1/health`.
- **Secrets** : `API_JWT_SECRET` (propre au serveur) et `API_DATABASE_URL` dans `serveur/.env`.

**Vérifié le 2026-12-04** : HTTPS 200 via le tailnet, conteneur lié à `127.0.0.1:3000`, sonde Kuma verte, dump nocturne `allonzy_api` présent.

**Raison** : la solution la plus fermée qui couvre le besoin de l'équipe, sans toucher aux données existantes.
