Décidé par l'agent (pilote auto)

# Suppression de photos de la galerie (T07.6, #38)

**Problème** : supprimer une ou plusieurs photos, par leur auteur ou l'administrateur, fichiers compris.

**Choix retenus**
- Route `POST /groupes/:groupeId/photos/suppression`, corps `{ ids }` (1 à 100, sans doublon) : un `DELETE` avec corps est mal servi par certains clients et proxys.
- Tout ou rien : une photo hors du groupe (404) ou d'un autre auteur pour un non-administrateur (403) annule toute la demande.
- Lignes effacées d'abord, en transaction, puis fichiers sur Garage : un fichier qui résiste reste orphelin (tracé), mais une photo n'est jamais affichée sans son fichier.
- Un message avec texte perd la photo (`onDelete: SetNull`) ; un message photo sans texte, qui serait vide, est effacé. `galerie:modifiee` fait relire galerie et conversation à tous.
- Mobile : bouton « Supprimer » du mode sélection avec confirmation dans la page (`SuppressionConfirmee`), affiché seulement si le lecteur a le droit ; le serveur revérifie.

**Raison** : le plus sûr pour les droits (vérifiés côté serveur, sans suppression partielle) et le plus simple qui couvre les critères.
