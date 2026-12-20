Décidé par l'agent (pilote auto)

# Téléchargement des photos sélectionnées (T07.5, #37)

**Problème** : enregistrer sur le téléphone une ou plusieurs photos cochées, en qualité d'origine, plusieurs dans un ZIP, avec progression et erreur. Ni le ticket ni la stack ne fixent où le ZIP est fabriqué ni où le fichier arrive.

**Choix retenu** :

- Une seule route `GET /groupes/:groupeId/photos/telechargement?ids=a,b` (membres actifs) : une photo renvoie le fichier stocké tel quel, plusieurs une archive ZIP sans compression (JPEG et PNG le sont déjà), produite en flux par l'API (`photos/zip.ts`, CRC de `node:zlib`, aucune dépendance ajoutée). 100 photos au plus (moins de 1 Go, pas de ZIP64) ; 30 téléchargements par IP et par quart d'heure, un seul à la fois par compte (429 sinon), client qui ne lit plus coupé après 60 s.
- `Content-Length` exact calculé d'avance à partir des tailles en base : le mobile affiche un pourcentage. Une photo dont la taille ne correspond pas coupe la connexion : jamais d'archive fausse présentée comme complète.
- Mobile : `expo-file-system` télécharge avec le jeton (renouvelé juste avant) dans le cache, puis la feuille de partage du téléphone s'ouvre (« Enregistrer l'image », Fichiers…), comme l'export de données. Le fichier est effacé du cache au téléchargement suivant, après un échec et à la déconnexion. Pas d'`expo-media-library` : nouvelle permission et module natif à ajouter.

**Raison** : un seul chemin, contrôlé par l'API (appartenance au groupe), sans service ni dépendance de plus ; le ZIP en flux garde la mémoire de l'API constante.
