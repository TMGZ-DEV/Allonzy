Décidé par l'agent (pilote auto)

# Galerie photo : ajout de photos (T07.1, #33)

**Problème.** Le ticket demande l'ajout de photos (JPG, PNG, HEIC, 10 Mo, 10 par envoi) et une galerie visible par tous les membres ; il exige une migration (modèle `Photo`) et une nouvelle route mobile.

**Choix retenus.**

- Envoi en trois temps, sur le module de stockage existant : `POST /groupes/:id/photos/envois` (1 à 10 URL présignées), dépôt direct sur Garage, puis `POST /groupes/:id/photos` par photo, qui vérifie le type réel et la taille avant de créer la ligne. `GET /groupes/:id/photos` rend les 500 plus récentes avec des URL de 5 minutes. Événement temps réel `galerie:modifiee`.
- Limite portée de 5 à 10 Mo (`PHOTO_TAILLE_MAX`), comme le critère. Le mobile contrôle d'abord la sélection (format, taille, nombre) avec un message par photo refusée.
- Toute photo est ré-encodée en JPEG sur le téléphone (expo-image-manipulator) : conversion du HEIC et retrait des métadonnées GPS. La réduction et les miniatures restent pour T07.10 ; la grille affiche la photo entière.
- Suppression du compte : ses photos de galerie sont effacées (base et Garage), comme le promet la politique de confidentialité (version 3) ; l'export RGPD les liste.
- Plafond de 1000 photos par groupe (409 `GALERIE_PLEINE`) ; un groupe supprimé efface aussi ses fichiers de Garage.
- Non fait : le serveur ne retire pas l'EXIF (seul le mobile ré-encode ; il faudrait lire tout le fichier dans l'API) ; pas de purge des envois abandonnés sous `envois/` ; la limite de 10 Mo vaut aussi pour les futures photos de profil.
- Mobile : écran `galerie/[id]` ouvert depuis l'onglet Plus, comme la liste commune.

**Raison.** Interprétation la plus simple des critères, sans faire passer les octets par l'API, et l'option la plus sûre pour les données personnelles.
