Décidé par l'agent (pilote auto)

# Transfert du rôle d'administrateur (#57)

**Problème** : l'administrateur doit pouvoir donner son rôle à un membre actif, sans qu'un groupe ait jamais zéro ou deux administrateurs.

**Choix retenus**

- Route `POST /groupes/:groupeId/admin`, corps `{ utilisateurId }`, réponse 204. L'ancien administrateur redevient simple membre (il peut ensuite quitter le groupe).
- Les deux écritures sont dans une transaction, filtrées sur le rôle : un transfert concurrent attend le verrou de la ligne de l'admin, puis échoue en 403. Pas d'index unique partiel en base (Prisma ne le décrit pas dans le schéma) : la règle reste dans le service.
- Mobile : bouton « Transférer mon rôle » dans l'onglet Plus, qui fait proposer « Choisir » sur chaque membre, puis une confirmation. Aucun nouvel écran ni jeton du thème.
- Pas de signal temps réel au nouvel administrateur : il voit son rôle au prochain rafraîchissement.
- Le transfert automatique au membre le plus ancien lors d'une suppression de profil est laissé à #3, qui pourra s'appuyer sur `transfererAdmin`.
