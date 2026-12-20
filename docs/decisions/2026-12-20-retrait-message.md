Décidé par l'agent (pilote auto)

# Retrait d'un message par son auteur (T03.3, #15)

**Problème** : l'auteur doit pouvoir retirer un de ses messages, avec confirmation, et le retrait doit se voir chez tous les membres ; le ticket laisse le choix entre disparition et « message supprimé ».

**Choix retenus** :

- `DELETE /groupes/:groupeId/messages/:messageId` → 204 ; 403 `MESSAGE_NON_SUPPRIMABLE` pour le message d'un autre membre ; 404 `MESSAGE_INTROUVABLE` s'il n'est pas (ou plus) dans le groupe ; 403 `ACCES_REFUSE` hors du groupe. Seul l'auteur, pas l'administrateur (le ticket ne le prévoit pas). Compté avec les envois dans la limite de débit.
- Suppression définitive (sondage, options et votes en cascade) : le message disparaît, sans trace « message supprimé ». Pas de migration ; l'auteur est dans la condition même du `deleteMany`, sans fenêtre entre contrôle et effacement.
- Temps réel : événement `message:supprime` `{ groupeId, messageId }` au salon du groupe ; le mobile le relit (Zod) et retire le message de son cache.
- Interface : appui long sur sa bulle ou son sondage (action « Supprimer » pour le lecteur d'écran), puis confirmation sous le message (« Annuler » / « Oui, supprimer »), mêmes libellés que pour une dépense.

**Raison** : la disparition est l'interprétation la plus simple qui couvre les critères, sans changer le schéma ni le contrat `Message` déjà lu par le mobile.
