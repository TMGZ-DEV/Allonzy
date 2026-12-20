Décidé par l'agent (pilote auto)

# Écran « Bienvenue » avant la connexion par e-mail (#125)

**Problème** : le ticket veut Apple et Google en premier, l'e-mail en lien secondaire, et des boutons conformes aux chartes. C'est un changement de navigation et des jetons du thème.

**Choix retenus**

- Nouvelle route `(public)/bienvenue`, cible de toute redirection sans session (partie connectée, lien d'invitation, déconnexion). Elle montre le nom de l'app, Apple (iOS seulement), Google, puis le lien « Continuer avec un e-mail » qui ouvre `/connexion`. L'écran `connexion` ne garde que l'e-mail, avec « Autres moyens de connexion » pour revenir.
- Bouton Google dessiné selon sa charte (logo « G » officiel en SVG, Roboto Medium 14, couleurs claires et sombres de Google) : nouveau jeton `marqueGoogle`, hors palette d'`identite.md` car imposé par Google. Dépendances libres ajoutées : `react-native-svg` (version Expo) et `@expo-google-fonts/roboto`.
- Bouton Apple inchangé : le bouton natif d'Apple est déjà conforme.
- Nouveau composant `Lien` (texte `primaire`, zone tactile de 44 pt) pour les actions secondaires.

**Raison** : un écran dédié garde la connexion e-mail intacte et rend l'ordre voulu évident ; respecter les chartes évite un refus à la revue des stores.
