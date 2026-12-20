Décidé par l'agent (pilote auto)

# Navigation et maquettes des écrans clés (T12.2)

**Problème.** La skill `design` exige un plan pour un nouveau motif d'interface (navigation) et le ticket demande la validation de Tomicho ; en pilote automatique, l'agent tranche seul.

**Choix retenu.** Une seule piste (`docs/design/maquettes/`) :

- non connecté : pile Connexion ↔ Inscription ;
- connecté : « Mes groupes » comme écran racine, sans onglets, profil derrière la pastille en haut à droite ;
- dans un groupe : 5 onglets en bas (Accueil, Dépenses, Messages, Agenda, Plus), le reste dans « Plus » ;
- dépenses et soldes sur le même onglet, séparés par un sélecteur ; tutoiement partout.

**Raison.** Presque tout se fait dans le contexte d'un groupe : des onglets globaux (Groupes, Dépenses, Messages) obligeraient à rechoisir le groupe à chaque onglet. Cinq onglets au plus restent lisibles sur téléphone ; les fonctions de Release 2 et 3 entrent dans Plus sans changer la barre.

**À revoir par Tomicho.** Choix des onglets, place du profil, tutoiement.
