---
name: backend
description: "À charger avant de modifier apps/api/ ou packages/shared/ : API Express, schéma Prisma et migrations, Socket.IO, authentification, stockage des photos (Garage) d'Allonzy."
---

## Périmètre
- `apps/api/` (API Express, Socket.IO, Prisma) et ses tests.
- `packages/shared/` : types et schémas Zod partagés avec le mobile.

## Point de départ
- Squelette Express posé par #79 : `apps/api/src/application.ts` (montage), `config.ts` (variables d'environnement validées), `erreurs.ts` (format d'erreur), `journal.ts` (journalisation) et leurs tests sont les modèles à imiter.
- Code partagé : `packages/shared/src/` (exporté par `index.ts`).
- Serveur de développement (PostgreSQL 17, Garage) : `docs/infra/serveur-de-developpement.md`.

## Règles
- Stack : Node.js + Express + TypeScript, Socket.IO, PostgreSQL + Prisma, validation des entrées avec Zod, authentification JWT.
- Les schémas Zod et types échangés avec le mobile vivent dans `packages/shared/`.
- Photos : stockage S3 compatible sur **Garage**. Le code n'utilise que l'API S3, jamais un client propre à Garage.
- Aucun secret dans le code ni dans les commits : variables d'environnement documentées dans un `.env.example`.
- Ticket qui touche l'authentification, le contrôle d'accès, les secrets, les dépendances ou les photos : charger aussi la skill `securite` et lancer le sous-agent `securite` avant la PR. Un constat critique se corrige avant la PR.
- Plugin `ponytail`, mode `full` : avant d'écrire, vérifier si le code, la bibliothèque standard ou une dépendance installée couvrent déjà le besoin ; ne jamais enlever validation, gestion d'erreurs ni sécurité ; lancer `/ponytail-review` sur le diff avant la relecture. Raccourcis assumés marqués `shortcut:` en commentaire. Plugin absent : le dire dans le compte rendu.
- Dans le compte rendu : le contrat exposé au mobile (routes, événements Socket.IO, types), en signalant ce qui a changé.

## Plan exigé pour
- Un changement de schéma de base (migration Prisma).
- Un changement d'un contrat d'API déjà utilisé par le mobile.

## Tests
- `npm run check` à la racine.
- Base de test dédiée ou simulations, jamais la base du serveur de développement.
- Au minimum : cas de succès, entrée invalide, utilisateur non autorisé.

## À définir
- Hébergement de l'API en production : à proposer dans un plan, pas à trancher seul.
