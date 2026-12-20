Décidé par l'agent (pilote auto)

# Désélectionner des photos (T07.4, #36)

**Problème** : le mode sélection de T07.3 permet déjà de décocher une photo (en la touchant de nouveau), mais pas de tout vider d'un geste ; « Annuler » vide la sélection mais quitte aussi le mode.

**Choix retenu** :

- Bouton « Tout désélectionner » (variante `contour`), à côté d'« Annuler », affiché seulement quand au moins une photo est cochée.
- Il vide la sélection mais garde le mode sélection ouvert, pour recocher aussitôt d'autres photos ; le compteur repasse à « Aucune photo sélectionnée ».

**Raison** : geste habituel des galeries mobiles, sans nouveau jeton de thème ; masquer le bouton quand il n'a rien à faire évite une action sans effet.
