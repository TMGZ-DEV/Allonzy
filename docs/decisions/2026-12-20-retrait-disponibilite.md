Décidé par l'agent (pilote auto)

# Retrait d'une disponibilité (T09.2, #47)

**Problème** : retirer une disponibilité, « uniquement les miennes » ; les meilleurs créneaux (T09.3, #48) ne sont pas encore calculés.

**Choix retenus** :

- `DELETE /groupes/:groupeId/disponibilites/:disponibiliteId` → 204 ; 404 `DISPONIBILITE_INTROUVABLE` si elle n'est pas (ou plus) dans le groupe ; 403 `DISPONIBILITE_NON_SUPPRIMABLE` si elle est à un autre membre, **administrateur compris** (le ticket dit « uniquement mes propres ») ; 403 `ACCES_REFUSE` hors du groupe. Compteur de 60 retraits par IP et par quart d'heure, propre à la route. Suppression définitive.
- Contrat `Disponibilite` inchangé : le mobile compare `membre.utilisateurId` à l'utilisateur connecté pour montrer le bouton « Retirer ».
- Interface : bouton « Retirer » sous chacune de mes périodes, confirmation dans la carte. Le composant de confirmation du calendrier (`SuppressionConfirmee`) passe dans `composants/` pour être partagé.
- Meilleurs créneaux : ils seront calculés à partir de la liste relue ; une disponibilité retirée n'y comptera donc plus. Rien à recalculer aujourd'hui.

**Raison** : même motif que le retrait d'une activité (T08.2), pour une interface cohérente et un code court.
