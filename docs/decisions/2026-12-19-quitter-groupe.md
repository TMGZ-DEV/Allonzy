Décidé par l'agent (pilote auto)

# Quitter un groupe (T02.6, #56)

**Problème** : le ticket ne fixe ni la route, ni ce que voit l'administrateur tant que le transfert de rôle (T02.7) n'existe pas, ni ce qui disparaît avec le groupe du dernier membre.

**Choix retenu** :

- `POST /groupes/:groupeId/quitter`, ouvert à tout membre actif (`exigerMembre`), réponse 204. Un simple membre reçoit `partiLe` (même retrait logique que T02.3, même signal `surMembreRetire`).
- Administrateur : refus `ADMIN_DOIT_TRANSFERER` (409) s'il reste un autre membre actif (partis et comptes supprimés exclus) ; sinon le groupe est supprimé en une seule requête conditionnelle, et ses dépenses, messages et invitations partent en cascade (soldes non réglés d'anciens membres compris). Raccourci assumé : un ajout validé pendant cette requête même peut disparaître avec le groupe.
- App : dans l'onglet Plus, bouton « Quitter le groupe » puis carte de confirmation (même motif que le retrait), retour à « Mes groupes ». L'administrateur qui n'est pas seul voit à la place une phrase qui l'invite à transférer son rôle.
- Limiteur par IP : même valeur que les ajouts, compteur séparé.

**Raison** : plus simple version qui couvre les critères, en réutilisant le contrôle d'accès et le signal temps réel du retrait ; T02.7 n'aura qu'à ajouter l'action de transfert.
