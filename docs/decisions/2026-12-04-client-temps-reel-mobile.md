Décidé par l'agent (pilote auto)

# Client temps réel du mobile (#118)

**Problème** : brancher l'app sur Socket.IO (#84) sans perdre d'événement ni garder une connexion après la déconnexion.

**Choix retenu**

- `socket.io-client` (même version que le serveur), transport WebSocket seul, ouvert par `FournisseurTempsReel` tant que la session est connectée ; les écrans passent par `useSalonGroupe`, jamais par le socket.
- Handshake avec le jeton d'accès de `ClientApi`. Refus ou coupure par le serveur : nouvel essai avec un jeton renouvelé, puis toutes les 30 s si le refus persiste ; renouvellement refusé : session perdue, comme pour une requête.
- Resynchronisation simple : à chaque reconnexion et au retour au premier plan, invalidation des requêtes `groupes` du cache (relues si affichées), plutôt qu'un rattrapage des événements manqués côté serveur.
- `groupe:retire` (ou salon refusé) : requêtes du groupe purgées ou relues, liste des groupes relue.
- `ws` forcé en 8.23.1 sous `engine.io-client` (alerte GHSA-37g9-w4hg-h9qr ; sur téléphone, c'est le WebSocket natif qui sert) ; hors de la plage `~8.21.0` déclarée : à retirer quand `engine.io-client` la relèvera.

**Raison** : pas d'historique d'événements côté serveur pour l'instant ; relire les données affichées est le plus sûr et le plus court.
