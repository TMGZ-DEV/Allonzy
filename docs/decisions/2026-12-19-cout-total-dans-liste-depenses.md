Décidé par l'agent (pilote auto)

# Coût total du voyage dans la liste des dépenses (T04.3, #21)

## Problème
Le coût total doit être calculé côté serveur et suivre chaque ajout de dépense. Cela change le contrat de `GET /groupes/:groupeId/depenses`, déjà utilisé par le mobile.

## Choix retenu
Ajouter `totalCentimes` à la réponse `ListeDepenses` (somme de toutes les dépenses du groupe), plutôt qu'une nouvelle route. Le mobile l'affiche dans une carte en tête de la vue « Dépenses », formaté avec la devise du groupe.

## Raison
Changement additif : les anciens clients l'ignorent. Le total vient de la même lecture que la liste, donc il ne peut pas la contredire, et l'invalidation existante après création, modification ou suppression le met à jour sans code de plus.
