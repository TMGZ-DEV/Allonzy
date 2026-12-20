Décidé par l'agent (pilote auto)

# Modifier ou supprimer une dépense (T04.5)

**Problème.** Le ticket ajoute deux routes (contrat d'API) et un écran (navigation) ; les skills backend et frontend exigent un plan.

**Choix retenus.**

- `PUT /groupes/:groupeId/depenses/:depenseId` remplace la dépense entière avec le corps de création (`schemaModificationDepense`) ; sans date, elle garde la sienne ; la devise ne change pas. Parts recalculées comme à la création, dans une transaction. `DELETE` répond 204, les parts partent en cascade.
- Droits vérifiés côté serveur : auteur (`creeParId`) ou administrateur, sinon 403 `DEPENSE_NON_MODIFIABLE` ; une dépense d'un autre groupe répond 404. Le champ `peutModifier` (ajout au type `Depense`) dit à l'app s'il faut montrer les boutons.
- Mobile : le formulaire de création devient `depenses/FormulaireDepense.tsx`, réutilisé par la nouvelle route `/modifier-depense/[groupeId]/[depenseId]`. La confirmation de suppression s'affiche dans l'écran de détail (pas `Alert`, sans effet sur le web).
- Payeur et participants doivent rester membres actifs : un membre parti n'est plus proposé à la modification ; le formulaire prévient que sa part sera répartie entre les participants cochés.

**Raison.** Réutiliser la validation et la répartition de la création ; le contrôle d'accès reste au serveur ; aucune migration.
