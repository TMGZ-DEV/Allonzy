Décidé par l'agent (pilote auto)

# Couche de données du mobile (#117)

**Problème** : chaque écran gérait seul ses appels, son chargement et ses erreurs.

**Choix** : TanStack Query (`@tanstack/react-query`), regroupé dans `apps/mobile/src/donnees/`.

- Les requêtes passent par le `ClientApi` de la session (renouvellement du jeton déjà géré là) ; un hook par besoin dans `requetes.ts`.
- Clés rangées par ressource dans `cles.ts` ; une modification invalide le préfixe touché (ex. `cles.groupes.tous` après la création d'un groupe).
- `EtatRequete` affiche `Chargement`, `EtatErreur` (message français de l'API, « Réessayer ») ou `EtatVide` de `Etats.tsx`.
- Données fraîches 30 s ; nouvel essai (2 au plus) seulement sur erreur réseau ou 5xx ; relecture au retour au premier plan (`AppState`) ; `Ecran` accepte `rafraichir` pour le tirer-pour-rafraîchir.
- Cache vidé à la déconnexion ou à la perte de session.

**Raison** : bibliothèque standard de React Native, gère cache, invalidation et premier plan sans code maison ; gratuite, sans service externe. Écartés : SWR (mutations et invalidation par préfixe moins complètes), état maison (tout à réécrire).

**Pas pour l'instant** : cache hors ligne persistant, relance à la reconnexion réseau (`onlineManager` demanderait NetInfo).
