Décidé par l'agent (pilote auto)

# Photo dans la messagerie (T03.5, #17)

**Problème** : joindre une photo à un message (migration Prisma, contrat d'API déjà utilisé par le mobile, élément d'interface sans maquette).

**Choix retenus** :

- La photo passe par le circuit de la galerie (T07.1, T07.10) : réduction en JPEG sur le téléphone, URL présignées, validation du type réel, puis ajout à la galerie du groupe. Le message porte seulement `photoId` (clé étrangère `ON DELETE SET NULL`). Une photo de la conversation se retrouve donc aussi dans la galerie : c'est un souvenir du voyage, et le cycle de vie (suppression du compte, du groupe, plafond de 1 000 photos) est déjà géré.
- Contrat : `POST /groupes/:id/messages` accepte `photoId` (optionnel, rétrocompatible) ; `contenu` peut alors être vide ; jamais de photo sur un sondage. Seule une photo de ce groupe ajoutée par l'auteur lui-même est acceptée (sinon 404). `Message.photo` (optionnel) donne l'identifiant et des URL de lecture de 5 minutes ; le mobile relit la conversation toutes les 4 minutes quand elle contient une photo.
- La contrainte SQL « texte non vide » est retirée : une photo effacée laisse un message vide, affiché « Photo retirée ». La règle reste vérifiée par Zod à l'envoi.
- Interface : bouton « Photo » à côté de « Sondage » ; la photo part aussitôt, sans légende, dans une bulle carrée de 200 pt (nouveau jeton `tailles.photoMessage`, absent de identite.md). Supprimer le message ne retire pas la photo de la galerie (suppression de photos : T07.6).

**Raison** : réutiliser l'envoi, la validation et la suppression des photos déjà en place, avec le moins de code nouveau.
