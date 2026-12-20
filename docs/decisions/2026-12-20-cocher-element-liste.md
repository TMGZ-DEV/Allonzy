Décidé par l'agent (pilote auto)

# Cocher un élément de la liste commune (#61)

**Problème** : T06.5 demande un état « fait » visible par tous, avec le nom de qui a coché, ce qui change le schéma (migration) et le contrat `ElementListe` déjà lu par le mobile.

**Choix retenu**

- Colonnes `fait` (booléen, faux par défaut) et `faitParId` (clé vers `Utilisateur`, `SET NULL`) sur `ElementListe`, avec une contrainte : pas de `faitParId` sans `fait`. Pas d'horodatage : aucun critère n'en a besoin.
- `PATCH /groupes/:groupeId/liste/elements/:elementId`, corps strict `{ fait }` ; tout membre actif coche ou décoche n'importe quel élément ; l'auteur est pris du jeton, jamais du corps ; un élément déjà dans l'état demandé ne change pas (le premier qui a coché le reste).
- `ElementListe` gagne `fait` et `faitPar` (`{ utilisateurId, pseudo }` ou null) : ajout de champs, compatible avec le mobile actuel.
- Ordre : à faire d'abord, cochés en bas, chacun par date d'ajout ; `ordonnerElements` (shared) reprend côté mobile l'ordre de l'API.

**Raison** : le plus simple qui couvre les trois critères, sur le modèle de `creePar` des dépenses et du pseudo des messages.
