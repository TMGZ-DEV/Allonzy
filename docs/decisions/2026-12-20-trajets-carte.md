Décidé par l'agent (pilote auto)

# Trajets sur la carte (T10.2, #51)

**Problème** : estimer distance, durée et tracé entre activités consécutives du calendrier sans compte ni service payant.

**Choix retenus** :

- **OSRM de FOSSGIS** (`routing.openstreetmap.de/routed-car`, celui d'openstreetmap.org), appelé par l'API : gratuit, sans clé. Une requête par seconde au plus, agent identifié ; trajets **en voiture** seulement (interprétation la plus simple du ticket).
- **Une requête par chaîne** de trajets consécutifs (étapes et tracés par `steps`), au plus 3 requêtes par lecture, lectures simultanées d'un groupe partagées ; une chaîne sans itinéraire est coupée en deux pour isoler le trajet en cause, et retenue. Un segment calculé en chaîne peut légèrement différer du même trajet calculé seul : accepté. Tracé simplifié à 150 points, réponse bornée à 2 Mo.
- **Cache en mémoire** (7 jours, 1 jour pour « sans itinéraire », 5 000 trajets), sans migration : perdu au redémarrage, les trajets sont alors recalculés.
- **Contrat** : `GET /groupes/:id/trajets` → `{ trajets }`, un par paire d'activités voisines du calendrier (une activité sans lieu n'est pas sautée : ses deux trajets sont « lieu-manquant »), `calcule` ou raison `lieu-manquant`, `sans-itineraire`, `en-attente`. Mêmes contrôles et plafonds que la carte (passés à 120 lectures par quart d'heure : deux lectures par ouverture).
- **Écran** : tracés en SVG (`react-native-svg`, déjà installé) sous les marqueurs, section « Trajets » avec distance et durée ou message clair.
- Politique de confidentialité passée en version 7 : positions envoyées à FOSSGIS.

**Raison** : seule voie gratuite et sans compte, cohérente avec la carte (T10.1). En production, le fournisseur d'itinéraires sera à revoir avec le géocodage (T16.1).
