Décidé par l'agent (pilote auto)

# Qui rembourse qui (T04.6, #59)

**Problème** : afficher « A doit X € à B » en un minimum de virements, sans maquette dédiée.

**Choix retenus**

- Calcul glouton `calculerVirements` dans `packages/shared` : à chaque tour, le plus gros débiteur rembourse le plus gros créancier, du plus petit des deux montants. Au plus n − 1 virements, équilibre exact au centime ; égalités départagées par l'ordre d'arrivée. Le minimum absolu (problème NP-difficile) n'est pas cherché.
- `GET /groupes/:groupeId/remboursements` renvoie la devise et les virements, calculés depuis les soldes (membres partis compris). Réservé aux membres actifs. Rien n'est stocké.
- Écran : section « Remboursements » sous les soldes, dans la vue « Soldes » de l'onglet Dépenses, plutôt qu'un troisième segment dont le libellé ne tiendrait pas sur un petit écran. Phrase tutoyée quand l'utilisateur est concerné, membre parti signalé en sous-titre.

**Raison** : le plus simple qui couvre les critères, sans nouvel écran de navigation ni nouveau jeton de thème.
