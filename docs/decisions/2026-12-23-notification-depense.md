Décidé par l'agent (pilote auto)

# Notification d'une nouvelle dépense (T11.2)

**Problème** : le ticket demande le titre, le montant total et la part dans la notification ; la fiche du service commun (T11.0) excluait tout montant. Ces textes passent par Expo, Apple ou Google et s'affichent sur l'écran verrouillé.

**Choix retenus**

- Le critère écrit du ticket l'emporte sur l'exclusion, qui était un choix d'agent. Exposition réduite : chaque participant ne reçoit que sa propre part, sans le nom ni la part d'un autre ; politique de confidentialité complétée (version 8). À revoir par Tomicho s'il préfère un texte générique.
- Conséquence de la limite connue de T11.0 : après une déconnexion hors ligne ou une session expirée, un téléphone resté lié à l'ancien compte peut afficher ses dépenses (titre, montant, part).
- Prévenus : les participants encore membres, qui n'ont pas coupé le groupe, sauf la personne qui saisit la dépense (comme pour ses propres messages). Un payeur qui ne participe pas n'est pas prévenu.
- À la création seulement, pas à la modification ni à la suppression : seule la création est dans le ticket.
- Pas d'espacement de 30 s (chaque texte est différent), mais au plus 20 notifications de dépense par membre, par groupe et par quart d'heure ; au-delà, la dépense reste visible dans l'app. Compteur en mémoire (`shortcut` assumé).
