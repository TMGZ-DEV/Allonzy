# Monorepo en workspaces npm (#73)

**Problème** : l'API et le mobile partagent des types et des schémas Zod qui doivent rester synchronisés.

**Choix retenu**

- Un seul dépôt en workspaces npm : `apps/api/`, `apps/mobile/`, `packages/shared/`.
- `@allonzy/shared` est consommé directement en sources TypeScript (`exports` vers `src/index.ts`), sans étape de compilation.
- `src/index.ts` est le seul point d'entrée : n'y ré-exporter que ce qui est public.
- Commandes lancées à la racine : `npm run check` (format:check, lint, typecheck, test).

**Raison** : un changement de contrat se voit tout de suite des deux côtés, sans publier ni compiler de paquet.
