Décidé par l'agent (pilote auto)

# Création d'une dépense (T04.1, #19)

**Problème** : le ticket exige une migration (modèles Dépense et Participation) et un nouvel écran, deux changements soumis à plan.

**Choix retenus**

- `Depense` garde sa `devise`, copiée du groupe par le serveur (jamais envoyée par le client), et son auteur (`creeParId`) ; payeur et participants pointent vers `Utilisateur` (comptes supprimés logiquement, les dépenses restent).
- `Participation` stocke la part de chacun en centimes : parts égales, les centimes en trop vont un par un aux premiers participants dans l'ordre des identifiants triés (somme toujours exacte, résultat indépendant de l'ordre envoyé). Les soldes (T04.4) et des parts libres plus tard liront cette colonne.
- Contraintes SQL : montant > 0, part ≥ 0, devise ISO, titre non vide. Montant borné à 999 999,99 côté Zod.
- Le payeur peut ne pas participer (cadeau, avance) ; payeur et participants doivent être membres actifs (422 `HORS_GROUPE` sinon).
- Sans date, le serveur prend le jour UTC ; l'app envoie toujours le jour local, prérempli à aujourd'hui.
- Navigation : écran empilé `/nouvelle-depense/[id]`, sur le modèle de `/inviter/[id]` (un fichier sous `groupes/[id]` deviendrait un onglet). Retour à l'onglet Dépenses après l'enregistrement.
- `GET /groupes/:groupeId/depenses` renvoie la devise du groupe avec la liste, pour l'afficher dans le formulaire.

**Raison** : le plus simple qui couvre les critères sans bloquer T04.2 à T04.6.
