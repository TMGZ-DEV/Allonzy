# Carte de navigation

Référence pour T12.4 (expo-router). Décision : `docs/decisions/2026-12-03-navigation-maquettes.md`.

```mermaid
flowchart TD
  demarrage([Ouverture de l'app]) -->|pas de session| bienvenue
  demarrage -->|session valide| groupes

  subgraph nonConnecte [Pile « non connecté »]
    bienvenue[Bienvenue : Apple, Google] -->|Continuer avec un e-mail| connexion
    connexion[Connexion] <--> inscription[Inscription]
  end

  bienvenue -->|succès| groupes

  connexion -->|succès| groupes
  inscription -->|succès| groupes

  subgraph connecte [Connecté]
    groupes[Mes groupes] --> profil[Mon profil]
    groupes --> creer[Créer un groupe]
    groupes --> rejoindre[Rejoindre avec un lien]
    groupes -->|toucher un groupe| onglets

    subgraph onglets [Onglets du groupe]
      accueil[Accueil]
      depenses[Dépenses]
      messages[Messages]
      agenda[Agenda]
      plus[Plus]
    end

    depenses --> detail[Détail d'une dépense]
    depenses --> ajout[Ajouter une dépense]
    accueil --> ajout
    plus --> membres[Membres]
    plus --> autres[Propositions, listes, photos, disponibilités, réglages]
  end

  profil -->|déconnexion| bienvenue
```

## Règles
- **Non connecté** : Bienvenue (Apple sur iOS, Google, puis le lien « Continuer avec un e-mail »), qui ouvre la pile Connexion ↔ Inscription par e-mail. L'app y renvoie toute personne sans session, et quitte cette pile dès la connexion (pas de retour arrière vers la connexion).
- **Connecté** : l'écran racine est « Mes groupes » (sans onglets). La pastille de profil, en haut à droite, ouvre « Mon profil », qui contient la déconnexion.
- **Dans un groupe** : barre de 5 onglets en bas, toujours visible : Accueil, Dépenses, Messages, Agenda, Plus. « ‹ Mes groupes » en haut de l'Accueil ramène à la liste. L'onglet ouvert à l'entrée est Accueil.
- Les écrans secondaires (détail, ajout, membres…) s'empilent au-dessus de l'onglet courant, avec un retour « ‹ ». Les formulaires d'ajout s'ouvrent en feuille du bas (rayon `grand`).
- Agenda (Release 2) et les entrées de Plus apparaissent quand leur fonctionnalité existe ; en attendant, l'onglet Agenda montre l'état vide « Bientôt disponible ».
- Un lien d'invitation ouvert sans session passe par la connexion, puis reprend l'ajout au groupe.
