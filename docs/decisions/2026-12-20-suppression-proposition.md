Décidé par l'agent (pilote auto)

# Suppression d'une proposition d'activité (T05.2, #25)

**Problème** : l'auteur d'une proposition ou l'administrateur doit pouvoir la retirer, avec confirmation ; le contrat `Proposition`, déjà lu par le mobile, doit dire au lecteur s'il en a le droit.

**Choix retenus** :

- `DELETE /groupes/:groupeId/propositions/:propositionId` → 204 ; 404 `PROPOSITION_INTROUVABLE` si elle n'est pas (ou plus) dans le groupe ; 403 `PROPOSITION_NON_SUPPRIMABLE` pour un autre membre ; 403 `ACCES_REFUSE` hors du groupe. Même règle que les dépenses (auteur ou administrateur), contrôlée côté serveur. Limite de débit : 60 par IP et par quart d'heure, compteur propre à la route.
- `Proposition` gagne `peutSupprimer` (ajout, pas de rupture) : le bouton « Supprimer » n'est montré qu'à qui peut s'en servir.
- Suppression définitive (pas de corbeille) ; un compte supprimé reste « Ancien membre » et sa proposition reste supprimable par l'administrateur.
- Interface : bouton « Supprimer » sur la carte, puis confirmation dans la carte (« Oui, supprimer » / « Annuler »), comme pour une dépense. La liste est relue après la suppression, et aussi après un échec (proposition déjà supprimée par un autre membre).
- Pas de temps réel : les autres membres la voient disparaître à la relecture de la liste (tirer pour rafraîchir), comme pour l'ajout.

**Raison** : reprendre la règle et le motif des dépenses garde l'interface cohérente et le code court.
