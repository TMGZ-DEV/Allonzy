Décidé par l'agent (pilote auto)

# Conditions d'utilisation : texte, acceptation et nouvelle version (T15.8)

**Problème** : faire accepter les conditions à la création du compte par e-mail, Google ou Apple, garder la version et la date, et redemander l'acceptation quand elles changent.

**Choix retenus**
- Un seul texte (`CONDITIONS_UTILISATION`, `packages/shared`, avec un numéro `version`), affiché par l'écran `/conditions` de l'app (accueil et « Mon profil ») et par la page publique `GET /conditions` de l'API, servie comme `/confidentialite` (`pages-legales.ts`).
- Base : `Utilisateur.conditionsVersion` et `conditionsAccepteesLe` (migration additive, nulles pour les comptes existants, qui devront donc accepter à leur prochaine ouverture).
- Un seul mécanisme pour les trois méthodes et pour les nouvelles versions : `GET /auth/moi` rend `conditionsAcceptees` (version acceptée = version en vigueur) ; tant qu'il est faux, la partie connectée de l'app mène à l'écran `accepter-conditions`, avant la création du profil. `POST /profil/conditions { version }` enregistre ; une autre version que celle en vigueur répond 409 `CONDITIONS_PERIMEES` (app restée sur un ancien texte). Refuser = se déconnecter.
- Raison : pas de changement des contrats de connexion Google, Apple et d'inscription déjà utilisés ; la même porte sert à la création et aux changements.

**Compromis à revoir par Tomicho**
- L'API ne refuse pas les autres routes tant que les conditions ne sont pas acceptées : seule l'app bloque. Plus strict : un middleware 403 sur toutes les routes sauf `auth`, `profil/conditions`, suppression et export.
- Âge minimum fixé à 15 ans (majorité numérique en France) ; adresse de contact renvoyée à la fiche des stores, comme la politique, en attendant le domaine de production (#132). Texte rédigé par l'agent, sans relecture juridique.
