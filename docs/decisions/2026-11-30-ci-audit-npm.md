# Vérification des PR et audit npm (#74)

**Problème** : une PR ne doit pas arriver sur `develop` avec un formatage, des types, des tests ou une dépendance cassés.

**Choix retenu**
- Workflow `.github/workflows/verification-pr.yml` sur chaque PR vers `develop` : `npm ci`, format:check, lint, typecheck, tests (avec un PostgreSQL 17 jetable), puis `npm audit --audit-level=critical`.
- Seuil de l'audit à `critical`, décidé par Tomicho.

**Raison** : les failles `high` actuelles viennent toutes de la chaîne Expo et Jest et ne se corrigent qu'en cassant Expo ; le seuil est à relever quand ce ne sera plus le cas.
