Décidé par l'agent (pilote auto)

**Problème.** Stockage des photos sur Garage, T13.7 (#85) : client S3 vers Garage, bucket privé, envoi et lecture par URL présignées, types et taille vérifiés côté serveur.

**Choix retenus.**

- Module `apps/api/src/photos/stockage.ts` (SDK AWS v3, path-style), sans route : T07.1 et T03.5 l'appelleront après `exigerMembre`. Variables `S3_*` facultatives, mais toutes ou aucune.
- Clé générée par l'API : envoi sous `envois/<groupeId>/<uuid>.jpg|png`, photo validée sous `groupes/…` ; une clé d'un autre groupe ou d'un autre dossier répond 404.
- URL présignées de 5 minutes. L'envoi signe `Content-Type` et `Content-Length` : Garage refuse un autre type ou une autre taille que ceux annoncés (5 Mo au plus).
- Après l'envoi, `validerEnvoi` lit la taille, l'ETag et les 16 premiers octets (signature JPEG ou PNG), puis copie le fichier sous `groupes/` à condition que l'ETag n'ait pas changé : l'URL d'envoi encore valable ne peut pas écraser une photo validée. Un fichier refusé est effacé.
- HEIC refusé par l'API : le téléphone convertit en JPEG avant l'envoi (T07.10), ce qui retire aussi la position GPS. L'API ne réencode pas les images (pas de `sharp`).
- Clé Garage `allonzy-api` ramenée à lecture et écriture, sans droit propriétaire ; bucket `allonzy-photos-test` pour les tests.
- Limites : envois jamais validés : aucun nettoyage (règle de cycle de vie sur `envois/` à poser, elle demande le droit propriétaire). EXIF non retiré par l'API si le client ne réencode pas.

**Reste à faire par Tomicho.** Les téléphones ne joignent pas Garage (`127.0.0.1:3900`) : publier Garage sur le tailnet (`sudo tailscale serve --bg --https=8446 http://127.0.0.1:3900`) puis mettre `S3_URL_PUBLIQUE` dans `serveur/.env` et le `compose.yaml`.
