Décidé par l'agent (pilote auto)

# Suppression du compte (T01.2)

**Problème** : supprimer un compte sans casser les dépenses, les parts et les messages des autres membres, qui référencent la ligne de l'utilisateur.

**Choix retenu** : `DELETE /api/v1/profil` (204), sans corps, anonymise la ligne au lieu de la supprimer, dans une transaction :

- e-mail, mot de passe, prénom, bio, photo effacés ; comptes Google et Apple et liens e-mail supprimés ; pseudo remplacé par « Ancien membre » (`PSEUDO_ANCIEN_MEMBRE`, refusé par `schemaPseudo` car il contient une espace) et `pseudoCle` par `~` + id : l'ancien pseudo redevient libre ;
- `supprimeLe` et `sessionsDepuis` posés, jetons de rafraîchissement révoqués, connexions Socket.IO coupées ;
- dans chaque groupe : un groupe sans autre membre actif est supprimé ; sinon un administrateur cède son rôle au membre actif le plus ancien (`rejointLe`), après son propre départ (index « un admin actif ») ; puis retrait logique (`partiLe`).

**Confirmation** : demandée par l'application (carte « Supprimer ton compte ? »), pas par un mot de passe : les comptes Google et Apple n'en ont pas. Le jeton d'accès (15 min) et la limitation à 20 essais par IP et par quart d'heure bornent le risque.

**Pas de migration** : les colonnes `supprimeLe` et `sessionsDepuis` existaient déjà. Aucune photo de profil n'est encore envoyée à Garage, donc aucun objet S3 à effacer.
