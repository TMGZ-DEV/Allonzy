Décidé par l'agent (pilote auto)

# Carte des activités (T10.1, #50)

**Problème** : choisir une carte et un géocodage sans compte ni service payant (interdit en pilote auto), placer les activités et signaler celles sans lieu exploitable.

**Choix retenus** :

- **OpenStreetMap, sans dépendance** : géocodage par Nominatim côté API (une requête par seconde au plus, agent identifié, pays du groupe en filtre) ; tuiles `tile.openstreetmap.org` affichées en images par un composant maison (`apps/mobile/src/carte/`), déplaçable au doigt, zoom par boutons. `react-native-maps` écarté : clé Google Maps (compte) sur Android.
- **Cache `LieuGeocode`** (migration) commun aux groupes, clé « pays:lieu normalisé », sans lien vers un utilisateur ni un groupe ; lieu introuvable retenté après 7 jours, panne jamais mise en cache.
- **Contrat** : `GET /groupes/:id/carte` → `{ points, sansPosition }` (activités du calendrier puis propositions ; raison `sans-lieu`, `introuvable` ou `en-attente`). Membres actifs seulement, 60 lectures par IP et par quart d'heure, 5 lieux nouveaux géocodés au plus par lecture (les suivants « en attente »).
- **Écran** : bouton « Carte des activités » dans l'onglet Plus (route `/carte/[id]`) ; marqueurs numérotés (primaire : activité, secondaire : proposition), détail sous la carte au toucher, liste « Pas sur la carte ». Jetons ajoutés : `hauteurCarte`, `marqueurCarte`.
- Politique de confidentialité passée en version 6 : lieux envoyés à OpenStreetMap, IP vue par ses serveurs de tuiles.

**Raison** : seule voie gratuite et sans compte ; les règles d'usage d'OpenStreetMap conviennent au développement. En production, un fournisseur de tuiles et de géocodage dédié sera à choisir (T16.1).
