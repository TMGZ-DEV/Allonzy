Décidé par l'agent (pilote auto)

# Réduire les photos et leur miniature avant l'envoi (T07.10, #66)

**Problème** : envoyer avec chaque photo de la galerie une miniature de 300 px, stockée sous une seconde clé dans Garage, ce qui change le schéma (migration Prisma) et le contrat d'envoi déjà utilisé par le mobile.

**Choix retenu** :

- La miniature est rangée à côté de la photo, sous une clé dérivée (`groupes/<groupe>/<uuid>.min.jpg`) ; la base ne garde qu'un booléen `Photo.miniature` (faux pour les photos d'avant T07.10, servies alors en taille réelle dans la grille).
- Contrat : la demande d'envoi annonce `tailleMiniature` (JPEG, 1 Mo au plus), la réponse donne une URL d'envoi de plus (`miniature`), la validation exige `cleMiniature`, et chaque photo de la galerie expose `miniature: { url, expireLe }`. Miniature obligatoire : une photo n'entre jamais sans elle ; l'une refusée, l'autre est effacée.
- Le téléphone (`photos/reduction.ts`) décode une fois la photo (orientation appliquée), écrit la photo à 1600 px de large au plus et la miniature à 300 px, en JPEG 75 %, sans métadonnées.

**Raison** : la clé dérivée évite de toucher aux suppressions existantes (compte, groupe, galerie pleine) : `supprimer` efface aussi la miniature, et effacer une clé absente ne fait rien côté S3. Exiger la miniature garde un seul chemin d'envoi, plus simple à vérifier.
