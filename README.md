# Allonzy

Application d'organisation de voyages en groupe (profils, groupes, dépenses partagées, calendrier commun, messagerie).

## Prérequis

- Node 22 (version indiquée dans `.nvmrc`). Le projet exige Node `>=22.12.0 <23` : l'installation échoue hors de cette plage (`engine-strict`).
- npm 10.
- Sur le téléphone : l'APK de développement (Android) ou Expo Go compatible SDK 58 (iPhone).

## Arborescence

- `apps/api/` : API (Express, Socket.IO, Prisma), squelette pour l'instant.
- `apps/mobile/` : application mobile (React Native, Expo).
- `packages/shared/` : types et contrats partagés, `@allonzy/shared`.

## Installation

Depuis la racine, une seule fois :

```bash
npm install
```

Il n'y a qu'un seul fichier de lock, à la racine : n'installez pas paquet par paquet. En CI, utilisez `npm ci`.

## Commandes

Toutes se lancent depuis la racine.

| Commande                 | Effet                                                  |
| ------------------------ | ------------------------------------------------------ |
| `npm run format`         | Formate le code avec Prettier.                         |
| `npm run format:check`   | Vérifie le formatage sans rien modifier.               |
| `npm run lint`           | Lance ESLint dans chaque paquet.                       |
| `npm run typecheck`      | Lance TypeScript (`tsc --noEmit`) dans chaque paquet.  |
| `npm test`               | Lance les tests de chaque paquet.                      |
| `npm run check`          | Enchaîne `format:check`, `lint`, `typecheck` et `test`. |

## Application mobile

Depuis la racine :

```bash
npm run start -w @allonzy/mobile
```

Ou, depuis `apps/mobile/` : `npm run start`. Puis ouvrez l'app de développement sur Android ; sur iPhone, ajoutez `-- --go` et scannez le QR code pour Expo Go. L'app vise l'API du serveur de développement (Tailscale requis) ; `APP_ENV=local` vise l'API locale.

## API

Copier `apps/api/.env.example` en `apps/api/.env` et y renseigner `DATABASE_URL` (et `TEST_DATABASE_URL`, base `allonzy_test`, pour les tests du schéma). Le client Prisma est généré par `npm install`.

```bash
npm run dev -w @allonzy/api       # lance l'API
npm run db:migrer -w @allonzy/api # applique les migrations (prisma migrate deploy)
npm run db:seed -w @allonzy/api   # données de démonstration (4 comptes, 1 groupe), relançable
npm run db:voyages -w @allonzy/api # voyages en groupe fictifs autour d'un compte existant (SEED_COMPTE), relançable
npm test -w @allonzy/api
```

Le seed exige `NODE_ENV=development` ou `test` et le mot de passe commun des comptes de démo dans `SEED_MOT_DE_PASSE` (`apps/api/.env`), transmis entre membres de l'équipe, jamais écrit dans le dépôt. Il refuse une base distante (sauf hôte listé dans `SEED_HOTES_AUTORISES`) et remet en état les comptes `@exemple.test` existants.

Nouvelle migration : `npx prisma migrate dev --name <sujet>` dans `apps/api/`, sur une base de développement.

## Paquet partagé

`@allonzy/shared` est consommé directement en sources TypeScript, sans étape de compilation. Un paquet qui l'utilise doit le déclarer dans son `package.json` :

```json
"@allonzy/shared": "*"
```

## Documentation

- [Serveur de développement](docs/infra/serveur-de-developpement.md) : rôle, architecture et impacts du serveur auto-hébergé.
- [Installer l'app sur son téléphone](docs/infra/installer-app-telephone.md) : APK de développement, Expo Go, Tailscale et choix de l'API.
- [Aide-mémoire du serveur](docs/infra/aide-memoire-serveur.md) : connexion, commandes et sauvegardes.
