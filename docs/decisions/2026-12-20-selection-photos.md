Décidé par l'agent (pilote auto)

# Mode sélection de la galerie (T07.3, #35)

**Problème** : cocher une ou plusieurs photos de la galerie pour une action groupée, sans perdre l'ouverture en grand d'une photo touchée (T07.2). Ni le ticket ni `docs/design/` ne fixent l'apparence d'une photo cochée.

**Choix retenu** :

- Entrée par un bouton « Sélectionner » au-dessus de la grille, ou par un appui long sur une photo (déjà cochée). Sortie par « Annuler ».
- En mode sélection, toucher une photo la coche ou la décoche au lieu de l'ouvrir ; le compteur « n photos sélectionnées » remplace le bouton.
- Photo cochée : cadre `traitEpais` en couleur `primaire`, image à l'opacité `appui`, pastille ronde `primaire` avec une coche « ✓ » (pas de bibliothèque d'icônes installée).
- Lecteurs d'écran : chaque photo devient une case à cocher (`checkbox`, état `checked`).
- Une photo cochée puis retirée de la galerie ne compte plus.

**Raison** : geste habituel des galeries mobiles, uniquement avec les jetons existants du thème ; l'action groupée (téléchargement, T07.5) viendra s'accrocher à cette sélection.
