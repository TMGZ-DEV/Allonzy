Décidé par l'agent (pilote auto)

# Soldes du groupe (T04.4, #22)

**Problème** : le ticket veut les centimes en trop dans l'ordre d'arrivée dans le groupe, alors que la création d'une dépense (#19) les donnait aux premiers identifiants triés. Il demande aussi un écran des soldes.

**Choix retenus**

- La création range désormais les participants par `rejointLe` (identifiant en cas d'égalité) avant `partsEgales`. Les dépenses déjà enregistrées gardent leurs parts : seule la répartition des nouvelles change.
- Les soldes se calculent à la lecture, à partir des parts enregistrées (`calculerSoldes` dans `packages/shared`) : payé moins dû, somme exactement nulle. Rien n'est stocké, donc rien ne peut se désynchroniser.
- `GET /groupes/:groupeId/soldes` renvoie la devise et tous les membres, partis compris (`parti: true`), dans l'ordre d'arrivée. Réservé aux membres actifs, comme les dépenses.
- Écran : sélecteur « Dépenses | Soldes » dans l'onglet Dépenses, comme sur la maquette `depenses.svg` (5 bis), sans nouvelle route. Signe toujours écrit, couleur succès ou erreur en plus. « Qui rembourse qui » reste pour T04.6.
- Mobile : la clé des soldes est sous celle des dépenses, donc relue après chaque nouvelle dépense.

**Raison** : le plus simple qui couvre les critères, fidèle à la maquette validée.
