Décidé par l'agent (pilote auto)

# Coût total du voyage dans la liste des dépenses (T04.3, #21)

## Problème

Le coût total doit être calculé côté serveur et suivre chaque ajout de dépense. Cela change le contrat de `GET /groupes/:groupeId/depenses`, déjà utilisé par le mobile.

## Choix retenu

Ajouter `totalCentimes` à la réponse `ListeDepenses` (somme en base de toutes les dépenses du groupe, indépendante d'une future pagination de la liste), plutôt qu'une nouvelle route. Le mobile l'affiche dans une carte en tête de la vue « Dépenses », formaté avec la devise du groupe.

## Raison

Changement additif : les anciens clients l'ignorent. Le total est lu sur le même instantané que la liste, et l'invalidation existante de la liste après un ajout le met à jour sans code de plus. Groupe sans dépense : l'état vide reste affiché, sans carte à 0.
