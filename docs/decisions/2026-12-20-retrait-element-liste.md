Décidé par l'agent (pilote auto)

# Retirer un élément de la liste commune (T06.2, #29)

**Problème** : qui peut retirer un élément, et faut-il confirmer ? L'élément n'enregistre pas son auteur.

**Choix retenus** :

- Contrat : `DELETE /groupes/:groupeId/liste/elements/:elementId` → 204 ; 404 `ELEMENT_INTROUVABLE` si l'élément n'est pas (ou plus) dans la liste de ce groupe. Diffuse `liste:modifiee` au salon du groupe, comme l'ajout.
- Tout membre actif peut retirer n'importe quel élément, comme il peut en ajouter : la liste est commune, et retenir l'auteur demanderait une migration que le ticket n'exige pas.
- Interface : « Retirer » à droite de chaque ligne, sans confirmation (un élément se rajoute en un geste) ; l'appui sur la ligne reste libre pour cocher (T06.5). Un 404 compte comme retiré.

**Raison** : interprétation la plus simple qui couvre les critères, sans migration ni changement des contrats existants.
