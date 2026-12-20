Décidé par l'agent (pilote auto)

# Écran de détail d'une dépense (T04.2, #20)

**Problème** : le détail d'une dépense ajoute un écran à la navigation et une route à l'API.

**Choix retenu**

- Écran `/depense/[groupeId]/[depenseId]`, empilé au-dessus des onglets du groupe dans la pile « connecté », comme `nouvelle-depense/[id]` : la barre d'onglets disparaît, « ‹ Dépenses » revient à la liste.
- Contenu repris de la maquette `depense-detail-ajout.svg` (5 ter), sans Modifier ni Supprimer, qui relèvent de T04.5 (#58). Date au format JJ/MM/AAAA, comme dans la liste.
- API : `GET /groupes/:groupeId/depenses/:depenseId`, réservée aux membres actifs. La dépense est cherchée dans le groupe de la route (`where: { id, groupeId }`) : celle d'un autre groupe répond 404 `DEPENSE_INTROUVABLE`.
- Cache : la clé du détail est rangée sous celle de la liste, donc relue avec elle.

**Raison** : même modèle que l'écran de création ; le filtre par groupe empêche de lire la dépense d'un autre groupe en changeant l'identifiant.
