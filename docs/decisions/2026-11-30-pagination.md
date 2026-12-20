# Pagination des listes

**Problème** : messages, dépenses et photos grossissent et changent pendant que l'utilisateur fait défiler la liste.

**Choix retenu** : pagination par curseur.

- Requête : `?limite=20&curseur=<valeur>` ; `limite` vaut 20 par défaut, 100 au plus.
- Réponse : `{ "elements": [...], "curseurSuivant": "…" }`, avec `curseurSuivant` à `null` sur la dernière page.
- Curseur opaque pour le mobile (date de création + `id`, encodés), tri stable du plus récent au plus ancien.
- Curseur invalide : erreur 400 au format commun.

**Raison** : contrairement à la pagination par page, pas de doublon ni de trou quand des éléments arrivent pendant le défilement.
