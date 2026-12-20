Décidé par l'agent (pilote auto)

# Modification d'une activité du calendrier (T08.3, #62)

**Problème** : le ticket dit « en tant que membre du groupe » sans préciser qui peut modifier l'activité d'un autre ; le contrat `Activite`, déjà lu par le mobile, change.

**Choix retenus** :

- Droit réservé à l'auteur de l'activité et à l'administrateur, comme le retrait (T08.2) et la modification d'une dépense (T04.5) : option la plus sûre, contrôlée côté serveur.
- `PUT /groupes/:groupeId/activites/:activiteId` → 200 avec l'activité ; corps = `schemaModificationActivite` (le schéma de création, donc les mêmes règles) ; 404 `ACTIVITE_INTROUVABLE`, 403 `ACTIVITE_NON_MODIFIABLE`, 403 `ACCES_REFUSE` hors du groupe ; limite de 60 par IP et par quart d'heure. Auteur et date de création inchangés.
- `Activite` gagne `peutModifier` (ajout, pas de rupture) : le bouton « Modifier » n'est montré qu'à qui peut s'en servir.
- Interface : nouvel écran `modifier-activite/[groupeId]/[activiteId]` dans la pile existante (comme `modifier-depense`), qui réutilise le formulaire de création prérempli ; l'activité est lue dans la liste du calendrier.
- Pas de temps réel : les autres membres voient la modification à la relecture du calendrier, comme pour l'ajout et le retrait.

**Raison** : reprendre la règle et le motif des dépenses et du retrait garde le code court et l'interface cohérente.
