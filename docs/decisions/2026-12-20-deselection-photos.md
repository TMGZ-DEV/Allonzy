Décidé par l'agent (pilote auto)

# Désélectionner des photos (T07.4, #36)

**Problème** : corriger la sélection de la galerie (T07.3) avant une action groupée. Décocher une photo existait déjà (toucher une photo cochée) ; il manquait « tout désélectionner en une action », distinct d'« Annuler » qui quitte le mode sélection.

**Choix retenu** :
- Bouton « Tout désélectionner » (variante `contour`), à côté d'« Annuler », affiché seulement quand au moins une photo est cochée.
- Il vide la sélection mais garde le mode sélection ouvert, pour recocher aussitôt d'autres photos ; le compteur repasse à « Aucune photo sélectionnée ».

**Raison** : geste habituel des galeries mobiles, sans nouveau jeton de thème ; masquer le bouton quand il n'a rien à faire évite une action sans effet.
