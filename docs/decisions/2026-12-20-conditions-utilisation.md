Décidé par l'agent (pilote auto)

# Conditions d'utilisation : texte, acceptation et nouvelle version (T15.8)

**Problème** : faire accepter les conditions à la création du compte par e-mail, Google ou Apple, garder la version et la date, et redemander l'acceptation quand elles changent.

**Choix retenus**

- Un seul texte (`CONDITIONS_UTILISATION`, `packages/shared`, avec un numéro `version`), affiché par l'écran `/conditions` de l'app (accueil et « Mon profil ») et par la page publique `GET /conditions` de l'API, servie comme `/confidentialite` (`pages-legales.ts`).
- Base : `Utilisateur.conditionsVersion` et `conditionsAccepteesLe` (migration additive, nulles pour les comptes existants, qui devront donc accepter à leur prochaine ouverture).
- Un seul mécanisme pour les trois méthodes et pour les nouvelles versions : `GET /auth/moi` rend `conditionsAcceptees` (version acceptée = version en vigueur) ; tant qu'il est faux, la partie connectée de l'app mène à l'écran `accepter-conditions`, avant la création du profil. `POST /profil/conditions { version }` enregistre ; une autre version que celle en vigueur répond 409 `CONDITIONS_PERIMEES` (app restée sur un ancien texte). Refuser = se déconnecter.
- Raison : pas de changement des contrats de connexion Google, Apple et d'inscription déjà utilisés ; la même porte sert à la création et aux changements.

- L'API applique aussi la règle (relecture sécurité, option la plus sûre) : `exigerConditions`, monté après `/auth` et `/profil`, répond 403 `CONDITIONS_A_ACCEPTER` sur les groupes, dépenses, messages et invitations. Accepter, exporter et supprimer son compte restent possibles.
- Seule la dernière acceptation est gardée (version et date de la première acceptation de cette version), y compris après la suppression du compte, comme preuve. Un test d'empreinte du texte oblige à augmenter `version` quand il change.

**Compromis à revoir par Tomicho**

- Pas d'historique des acceptations successives (v1 puis v2) : à ajouter (table en insertion seule) si une preuve juridique complète est voulue.
- Âge minimum fixé à 15 ans (majorité numérique en France) ; adresse de contact renvoyée à la fiche des stores, comme la politique, en attendant le domaine de production (#132). Texte rédigé par l'agent, sans relecture juridique.
