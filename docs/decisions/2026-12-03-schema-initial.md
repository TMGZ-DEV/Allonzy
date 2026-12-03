Décidé par l'agent (pilote auto)

# Schéma initial de la base (#80)

**Problème** : le ticket exige un plan du schéma validé par Tomicho avant la migration ; en pilote automatique, l'agent tranche.

**Choix retenu**
- Prisma 7.10.1, avec `effect` forcé en 3.22.6 (`overrides`) contre la faille ReDoS de la 3.20.0 (client `prisma-client` généré dans `apps/api/src/generated/`, non versionné ; pilote `pg` via `@prisma/adapter-pg`), identifiants UUID.
- `Utilisateur` : e-mail en minuscules, unique et effaçable (suppression de compte) ; pseudo unique sans casse via `pseudoCle` ; `motDePasseHash` facultatif (algorithme choisi par T13.3) ; `supprimeLe`.
- `Groupe` : pays ISO 3166-1 alpha-2, devise ISO 4217, jours `date`, fin ≥ début.
- `Membre` : rôle `ADMIN`/`MEMBRE`, retrait logique `partiLe` (le `leftAt` du ticket), une adhésion par personne et par groupe (un retour efface `partiLe`), un seul admin actif par groupe (index partiel).
- `JetonRafraichissement` : empreinte SHA-256 seulement, `familleId` pour révoquer une famille en cas de réutilisation, `revoqueLe`.
- Contraintes `CHECK` (formats, e-mail et `pseudoCle` en minuscules, empreinte hexadécimale) et index partiel écrits en SQL dans les migrations : la base garantit les formats même si une route oublie de valider. Mêmes formats en Zod dans `packages/shared` (`formats.ts`).
- Pas encore de modèle avec montant : la règle des centimes entiers s'appliquera à `Depense` (#19).

**Raison** : couvrir les tickets suivants (T13.3, T01.x, T02.x) sans migration corrective, et laisser à la base les règles qui ne doivent jamais être violées.
