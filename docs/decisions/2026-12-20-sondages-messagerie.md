Décidé par l'agent (pilote auto)

# Sondages dans la messagerie (T03.4, #16)

**Problème** : ajouter des sondages à la conversation (migration Prisma, contrat d'API déjà utilisé par le mobile, nouvel élément d'interface sans maquette).

**Choix retenus** :

- Un sondage est un `Message` qui a des options : `contenu` porte la question, `OptionSondage` (2 à 6, ordonnées) et `VoteSondage` (clé `messageId + utilisateurId` : un vote par membre) s'y rattachent. Pas de table `Sondage` séparée : elle n'aurait porté que la question. Une clé étrangère composée garantit qu'un vote vise une option de son propre sondage.
- Contrat : `POST /groupes/:id/messages` accepte `options` (champ optionnel, rétrocompatible) ; `PUT /groupes/:id/messages/:messageId/vote` `{ optionId }` crée ou remplace le vote ; `Message.sondage` (optionnel) liste les options avec leurs `votants` ; nouvel événement `message:modifie` pour les résultats en direct.
- Votes visibles de tous les membres (identifiants des votants), comme les dépenses : un seul objet diffusé à tout le salon, et chacun retrouve son propre vote. Les votes figurent dans l'export des données personnelles ; ceux d'un membre parti ou d'un compte supprimé restent comptés, comme ses messages.
- Interface : bouton « Sondage » à côté d'« Envoyer », formulaire à la place de la conversation (pas de nouvelle route), carte de sondage avec barres de proportion aux couleurs du thème (`primaire`, `surfaceAlt`).

**Raison** : réutiliser l'envoi idempotent, la pagination, le contrôle d'adhésion et la diffusion déjà en place pour les messages, avec le moins de code nouveau.
