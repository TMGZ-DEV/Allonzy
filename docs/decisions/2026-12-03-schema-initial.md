Décidé par l'agent (pilote auto)

# Schéma initial de la base (#80)

**Problème** : le ticket exige un plan du schéma validé par Tomicho avant la migration ; en pilote automatique, l'agent tranche.

**Choix retenu**

- Prisma 7.10.1, client généré dans `apps/api/src/generated/` (non versionné), pilote `pg`, identifiants UUID ; `effect` forcé en 3.22.6 (`overrides`) contre la faille ReDoS de la 3.20.0.
- `Utilisateur` : e-mail en minuscules, unique, effaçable ; pseudo unique sans casse via `pseudoCle` (minuscules ; compte supprimé : `~` + id sans tirets) ; `motDePasseHash` facultatif (algorithme choisi par T13.3) ; `supprimeLe`.
- `Groupe` : pays ISO 3166-1 alpha-2, devise ISO 4217, jours `date`, fin ≥ début. `Membre` : rôle `ADMIN`/`MEMBRE`, retrait logique `partiLe` (le `leftAt` du ticket), une ligne par personne et par groupe (un retour remet `partiLe` à null), un seul admin actif (index partiel non différable : démoter puis promouvoir dans une transaction).
- `JetonRafraichissement` : empreinte SHA-256 hexadécimale seulement, `familleId` pour révoquer une famille réutilisée, `revoqueLe`.
- Contraintes `CHECK` et index partiel en SQL dans les migrations ; mêmes formats en Zod dans `packages/shared/src/formats.ts`.

**Pour les tickets suivants** : invitations (T02.2) et dépenses en centimes (#19) auront leur migration ; T01.2 révoque les jetons (la suppression logique ne déclenche pas la cascade) ; pseudo limité à l'ASCII dans le Zod de T01.1 (`lower()` de PostgreSQL et `toLowerCase()` diffèrent hors ASCII) ; index sur `expireLe` quand T13.3 écrira la purge.

**Raison** : la base garantit les règles qui ne doivent jamais être violées, même si une route oublie de valider.
