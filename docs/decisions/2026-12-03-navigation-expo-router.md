Décidé par l'agent (pilote auto)

# Squelette de navigation avec expo-router (T12.4)

**Problème.** La skill `frontend` exige un plan pour la navigation et pour le choix de la bibliothèque de navigation et d'état.

**Choix retenu.**

- expo-router (routes par fichiers dans `apps/mobile/src/app/`), comme l'annonce la carte `docs/design/maquettes/navigation.md` : groupe `(public)` (connexion, inscription) et groupe `(connecte)` (Mes groupes, profil, `groupes/[id]` avec 5 onglets).
- Redirections par `<Redirect>` dans la disposition de chaque groupe, selon un contexte React `useSession` ; pas de bibliothèque d'état. Session simulée en mémoire jusqu'à T13.3.
- Pas d'en-têtes natifs : chaque écran garde son titre via `Ecran`, qui suit maintenant les zones sûres. Onglets sans icônes tant que les icônes Lucide ne sont pas installées.
- `overrides` de `react` à la racine : l'installation d'expo-router hissait React 19.3.1 à côté du 19.3.0 de l'app, deux copies qui cassent les hooks.
- Reporté : reprise du lien d'invitation après connexion (T02.2), boutons « Créer un groupe » et « Rejoindre » (T02.1, T02.2), pastille de profil en haut à droite (T01.6).

**Raison.** C'est la solution officielle d'Expo, déjà prévue par la carte, qui gère les liens profonds (invitations) sans code en plus. Un contexte suffit pour un seul état global.
