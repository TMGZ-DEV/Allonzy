Décidé par l'agent (pilote auto)

# Création d'un groupe (T02.1, #8)

**Problème** : le ticket demande un pays « choisi dans une liste », une devise choisie à la création et des dates sans heure, sans dire quelles listes ni quel sélecteur de date.

**Choix retenus**

- Pays : les 249 codes ISO 3166-1 alpha-2 officiels, avec leurs noms français figés dans `packages/shared/src/pays.ts` (tirés d'ICU), pour ne pas dépendre de l'`Intl` du téléphone. L'API refuse tout code hors liste.
- Devises : 16 devises courantes, toutes à 2 décimales (`DEVISES` dans `packages/shared/src/groupes.ts`), l'euro par défaut. Les devises sans centimes (JPY, KRW…) sont écartées tant que les montants sont stockés en centimes ; les ajouter demandera de gérer leur nombre de décimales.
- Dates : saisies au clavier au format JJ/MM/AAAA, converties en AAAA-MM-JJ ; stockées à minuit UTC dans des colonnes `date`. Pas de nouvelle dépendance de calendrier natif pour ce ticket.
- Création réservée à un compte actif dont le profil est créé (403 `PROFIL_REQUIS` sinon) ; groupe et adhésion administrateur écrits en une seule requête Prisma.
- Après la création, le mobile ouvre le groupe ; la liste « Mes groupes » (T02.5) est invalidée.

**Raison** : interprétation la plus simple qui couvre les critères, sans dépendance nouvelle ni migration (le modèle `Groupe` existait déjà).
