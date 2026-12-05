# Maquettes basse fidélité

Écrans clés d'Allonzy (T12.2), en mode clair, avec les valeurs de `../identite.md`. Elles fixent la structure et la navigation, pas le rendu final. Proposition de l'agent en pilote automatique, à valider par Tomicho.

| Écran | Fichier |
|---|---|
| Carte de navigation | [navigation.md](navigation.md) |
| Bienvenue (Apple, Google, lien e-mail) | ![](bienvenue.svg) |
| Connexion, inscription par e-mail | ![](connexion-inscription.svg) |
| Mes groupes (rempli et vide) | ![](mes-groupes.svg) |
| Accueil d'un groupe, onglet Plus | ![](accueil-groupe.svg) |
| Dépenses (liste et soldes) | ![](depenses.svg) |
| Détail et ajout d'une dépense | ![](depense-detail-ajout.svg) |
| Messagerie | ![](messagerie.svg) |
| Chargement, erreur, erreurs ponctuelles | ![](etats.svg) |

## Conventions
- Tutoiement dans toute l'app (public étudiant).
- Une seule action orange (`secondaire`) par écran : l'action de groupe principale (créer un groupe, ajouter une dépense).
- Carrés arrondis gris = icônes Lucide à choisir pendant T12.3 ; pastilles rondes = avatars (initiales si pas de photo).
- Montants : signe `+` ou `−` toujours écrit, couleur `succes` / `erreur` en plus, chiffres tabulaires alignés à droite.
- Titres trop longs (nom de groupe, de dépense) : une ligne, coupés par « … ».

## États vide, chargement et erreur

Trois motifs communs (`etats.svg`) :
- **Chargement** : squelette (formes `bordure` à la place des cartes), jamais d'écran blanc. Après 10 s sans réponse, passer à l'erreur. Dans la messagerie, l'historique ancien charge en haut avec une ligne discrète.
- **Vide** : illustration simple, phrase qui explique, action qui débloque.
- **Erreur** : plein écran avec « Réessayer » si rien n'a pu être chargé ; sinon erreur ponctuelle (message sous le champ, message non envoyé avec « Réessayer », bandeau `alerte` « Hors ligne » qui garde les dernières données, message en bas pour une action refusée).

| Écran | Vide | Erreur |
|---|---|---|
| Connexion / inscription | — | sous le champ : « E-mail ou mot de passe incorrect. », « Cet e-mail est déjà utilisé. », « 8 caractères minimum » |
| Mes groupes | « Aucun voyage pour l'instant » + Créer un groupe / Rejoindre avec un lien | « Impossible de charger tes groupes » + Réessayer |
| Accueil du groupe | chaque carte a sa phrase : « Aucune dépense pour l'instant », « Aucun message », « Aucune activité prévue » | plein écran + Réessayer ; groupe quitté ou retiré : retour à Mes groupes avec « Tu n'as plus accès à ce groupe. » |
| Dépenses | « Aucune dépense. Ajoute la première ! » + Ajouter une dépense ; Soldes : « Tout le monde est à 0 € » | plein écran + Réessayer ; formulaire : message sous le champ |
| Messagerie | icône Lucide `message-circle` + « Aucun message, lance la conversation » | message non envoyé : « Non envoyé · Réessayer » sous la bulle ; connexion perdue : bandeau Hors ligne |
