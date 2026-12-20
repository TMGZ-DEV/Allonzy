Décidé par l'agent (pilote auto)

# Nombre de voyages (T01.5)

**Problème** : le ticket demande un compteur de voyages terminés sur le profil, sans dire où l'afficher ni comment le relier au compteur de pays (T01.4).

**Choix retenus**

- Champ `voyages` ajouté au type `Profil`, rendu partout où `paysVisites` l'est (`/profil`, `/profil/centres-interet`, `/auth/moi`). Ajout de champ seulement.
- Un seul calcul (`compterVoyages` dans `apps/api/src/profil/voyages.ts`) rend les deux compteurs à partir des mêmes voyages terminés : même jour UTC, même règle du groupe quitté avant la fin. Une seule requête par lecture du profil.
- Un voyage = un groupe : deux groupes au même endroit comptent deux voyages.
- Affichage : deux cartes côte à côte sous la bio, « voyage(s) » puis « pays visité(s) », avec les jetons existants.

**Raison** : interprétation la plus simple qui couvre les critères, sans migration, et cohérente avec T01.4.
