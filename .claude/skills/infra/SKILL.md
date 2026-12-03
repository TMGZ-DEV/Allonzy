---
name: infra
description: "À charger avant de toucher au serveur de développement d'Allonzy (Docker Compose, PostgreSQL, Garage, Uptime Kuma, sauvegardes, Tailscale) ou à sa documentation dans docs/infra/."
---

## Périmètre
- `docs/infra/` : `serveur-de-developpement.md` (rôle, architecture, choix) et `aide-memoire-serveur.md` (commandes du quotidien).
- `/home/tmz/allonzy/serveur/` (hors dépôt git) : `compose.yaml`, `garage.toml`, `backup.sh`, `.env`.
- Ajout futur de l'API comme service du `compose.yaml`.

## Point de départ
- Lire d'abord `docs/infra/serveur-de-developpement.md`, puis la section utile de l'aide-mémoire.
- Services : `db` (PostgreSQL 17), `garage` (Garage v2.1.0, S3), `uptime-kuma`. Données dans des volumes Docker.

## Règles
- **Ne jamais afficher, lire à voix haute ni committer `serveur/.env`** ni aucune clé (Garage, Postgres, Tailscale). Pour vérifier une variable : tester sa présence, pas sa valeur.
- Aucun port exposé sur Internet : les services écoutent sur `127.0.0.1` ; l'accès distant passe par Tailscale ou un tunnel SSH.
- Le serveur de développement n'est pas la production : jamais de données réelles d'utilisateurs.
- Garage via l'API S3 uniquement, adressage path-style ; variables `S3_*` et `DATABASE_URL` documentées dans `.env.example` côté API.
- Une commande destructrice (`docker compose down -v`, suppression de volume, restauration de sauvegarde, `DROP`) : jamais sans accord explicite de Tomicho.
- Toute modification de `serveur/` est reportée dans `docs/infra/` dans la même PR (le dossier `serveur/` n'est pas versionné).
- Ticket qui touche l'exposition réseau, les secrets ou les sauvegardes : charger aussi la skill `securite`.

## Plan exigé pour
- Un nouveau service, un changement de port, de volume ou d'image dans `compose.yaml`.
- Un changement du script ou de l'horaire des sauvegardes.
- Tout changement de pare-feu, SSH ou Tailscale.

## Tests
- `docker compose config -q` dans `serveur/` avant tout redémarrage.
- Après changement : `docker compose ps` (services `healthy`), puis vérifier Uptime Kuma.
- Sauvegardes : lancer `backup.sh` à la main et vérifier que l'archive est créée et non vide.

## À définir
- Copie des sauvegardes hors machine (chiffrée) : exigée avant la production, à proposer dans un plan.
- Hébergement de production : décidé avec la skill `backend`, jamais seul.
