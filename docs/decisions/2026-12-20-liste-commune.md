Décidé par l'agent (pilote auto)

# Liste commune d'un groupe (T06.3, #30)

**Problème** : associer à chaque groupe une liste commune, lisible par tous ses membres ; migration Prisma et nouvel écran (changement de navigation) sans maquette. Les éléments de la liste relèvent de T06.1 (#28).

**Choix retenus** :

- Table `ListeCommune` (`groupeId` unique, suppression en cascade avec le groupe), sans éléments : le modèle Élément vient avec T06.1.
- Liste créée à sa première lecture (`upsert`, `INSERT … ON CONFLICT`) plutôt qu'à la création du groupe : les groupes déjà en base, ceux de la démo et ceux des tests en ont une sans remplissage ni code en double.
- Contrat : `GET /groupes/:id/liste` → `{ id, groupeId, creeLe }`, réservé aux membres actifs (tout membre, pas seulement l'administrateur). T06.1 y ajoutera `elements`.
- Temps réel : rien à diffuser tant qu'aucune modification n'existe ; T06.1 et T06.2 diffuseront leurs changements au salon du groupe.
- Interface : bouton « Liste commune » dans l'onglet Plus, qui ouvre l'écran `liste/[id]` (pile, comme `nouvelle-proposition/[id]`), plutôt qu'un sixième onglet. Écran vide tant que T06.1 n'est pas fait.

**Raison** : interprétation la plus simple qui couvre les critères sans empiéter sur T06.1 et T06.2.
