# Montants en centimes

**Problème** : les nombres à virgule flottante faussent les calculs de dépenses (0,1 + 0,2 ≠ 0,3).

**Choix retenu**

- Montants stockés, calculés et échangés en entiers de centimes (`montantCentimes: 1250` pour 12,50 €), jamais en décimaux.
- La devise (code ISO 4217, ex. `EUR`) accompagne toujours le montant ; un groupe a une devise.
- Saisie : 2 décimales au plus, converties en centimes à la validation.
- Partage : le reste d'une division est attribué centime par centime dans l'ordre d'arrivée (10 € / 3 = 3,34 + 3,33 + 3,33).
- Mobile : formatage dans la devise du groupe seulement à l'affichage.

**Raison** : calcul exact ; règles reprises de l'audit pour #19, #21 et #22.
