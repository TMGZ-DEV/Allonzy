Décidé par l'agent (pilote auto)

# Liste personnelle (T06.4)

**Problème** : une liste propre à chaque utilisateur, consultable depuis chaque groupe et depuis le profil, sans que les autres la voient (migration Prisma et nouvel écran : plans exigés par les skills backend et frontend).

**Choix retenus**

- Une seule liste par utilisateur, la même dans tous les groupes (lecture la plus simple de « depuis chaque groupe ou depuis mon profil »). Table `ElementPersonnel` (libellé, coché, date) reliée à `Utilisateur`, sans table de liste : il n'y a rien d'autre à y ranger.
- Routes `GET /liste-personnelle`, `POST /liste-personnelle/elements`, `PATCH` et `DELETE /liste-personnelle/elements/:id`, sans identifiant d'utilisateur dans l'adresse : chaque requête filtre par l'utilisateur du jeton, l'élément d'un autre répond 404. Mêmes schémas, borne (300) et limite d'écritures que la liste commune.
- Pas de temps réel : personne d'autre ne modifie cette liste.
- Données personnelles : incluse dans l'export, effacée à la suppression du compte, citée dans la politique (version 5).
- Navigation : écran `/ma-liste` dans la pile connectée, ouvert par un bouton « Ma liste personnelle » dans l'onglet Plus du groupe et dans le profil ; mêmes composants que la liste commune (`listes/ListeEditable.tsx`).
