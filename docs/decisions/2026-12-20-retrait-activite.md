Décidé par l'agent (pilote auto)

# Retrait d'une activité du calendrier (T08.2, #44)

**Problème** : le ticket dit « en tant que membre du groupe » sans préciser qui peut retirer quelle activité ; le contrat `Activite`, déjà lu par le mobile, doit dire au lecteur s'il en a le droit.

**Choix retenus** :

- Droit réservé à l'auteur de l'activité et à l'administrateur du groupe (option la plus sûre, même règle que les propositions et les dépenses), contrôlé côté serveur.
- `DELETE /groupes/:groupeId/activites/:activiteId` → 204 ; 404 `ACTIVITE_INTROUVABLE` si elle n'est pas (ou plus) dans le groupe ; 403 `ACTIVITE_NON_SUPPRIMABLE` pour un autre membre ; 403 `ACCES_REFUSE` hors du groupe. 60 retraits par IP et par quart d'heure, compteur propre à la route. Suppression définitive.
- `Activite` gagne `peutSupprimer` (ajout, pas de rupture) : le bouton « Retirer » n'est montré qu'à qui peut s'en servir.
- Interface : bouton « Retirer » sur la carte, puis confirmation dans la carte (« Oui, retirer » / « Annuler »). La confirmation est factorisée avec celle des propositions. Le calendrier est relu après le retrait, et aussi après un échec.
- Pas de temps réel : les autres membres voient l'activité disparaître à la relecture (ouverture ou tirer pour rafraîchir), comme pour l'ajout.

**Raison** : reprendre la règle et le motif des propositions garde l'interface cohérente et le code court ; si tout membre doit pouvoir retirer n'importe quelle activité, il suffit d'élargir `peutSupprimer`.
