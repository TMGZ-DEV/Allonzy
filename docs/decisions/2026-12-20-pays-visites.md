Décidé par l'agent (pilote auto)

# Nombre de pays visités (T01.4)

**Problème** : le ticket demande un compteur de pays « exposé dans l'API du profil » à partir des voyages terminés, sans dire quel jour fait foi, ni si un groupe quitté compte, ni où l'afficher.

**Choix retenus**

- Champ `paysVisites` ajouté au type `Profil` : rendu par `GET/POST/PUT /profil`, `PUT /profil/centres-interet` et `GET /auth/moi` (que lit l'écran « Mon profil »). Ajout de champ seulement, aucun contrat existant ne casse.
- Calculé à chaque lecture (`apps/api/src/profil/voyages.ts`), pas stocké : il suit tout seul un nouveau voyage, un départ ou une suppression de groupe.
- Voyage terminé : date de fin avant le jour UTC du serveur, comme les disponibilités. Un écart d'un jour autour de minuit est accepté.
- Groupe quitté avant la fin de son dernier jour : non compté, même règle que T01.5 (audit), pour que les deux compteurs reposent sur les mêmes voyages.
- Affichage : une carte sous la bio, le nombre en `titreSection` et « pays visité(s) » en texte secondaire ; aucun nouveau jeton de thème.

**Raison** : interprétation la plus simple qui couvre les critères, sans migration.
