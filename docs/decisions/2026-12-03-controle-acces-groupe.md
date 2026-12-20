Décidé par l'agent (pilote auto)

# Contrôle d'accès membre et admin d'un groupe (#82)

**Problème** : chaque route d'un groupe doit vérifier l'adhésion sans réécrire le contrôle, ni révéler l'existence d'un groupe à un étranger.

**Choix retenu**

- `apps/api/src/groupes/acces.ts` : `exigerMembre(prisma)` et `exigerAdmin(prisma)`, placés après `exigerAuthentification` sur toute route `/groupes/:groupeId/…` ; `membreCourant(res)` donne l'adhésion (`id`, `groupeId`, `role`).
- Membre actif = ligne `Membre` avec `partiLe` nul et compte non supprimé (`supprimeLe` nul) : un jeton d'accès encore valide ne suffit plus après un départ ou une suppression.
- Réponses : 401 sans jeton valide ; 403 `ACCES_REFUSE` pour un non-membre, que le groupe existe ou non ; 403 `ADMIN_REQUIS` pour un membre sur une action d'admin ; 400 si `:groupeId` n'est pas un UUID (`schemaIdentifiant` partagé), pour ne jamais passer une valeur invalide à PostgreSQL.
- Les routes filtrent ensuite leurs requêtes par `membreCourant(res).groupeId` (et l'identifiant de la ressource), jamais par une valeur du corps.

**Limite acceptée** : le contrôle a lieu en début de requête ; un départ simultané à une écriture peut la laisser passer (fenêtre de quelques millisecondes).

**Raison** : un seul point de contrôle, testé une fois, et la réponse la plus discrète pour un non-membre.
