Décidé par l'agent (pilote auto)

# Retrait d'un membre (T02.3, #10)

**Problème** : le ticket ne fixe ni la forme de la route, ni la place de l'action dans l'app, ni ce que reçoivent les autres membres.

**Choix retenu** :

- `DELETE /groupes/:groupeId/membres/:utilisateurId`, réservé à l'administrateur (`exigerAdmin`), réponse 204. Pose `partiLe` (retrait logique, dépenses gardées). Refus : `ADMIN_NON_RETIRABLE` (409) s'il vise l'administrateur lui-même, `MEMBRE_INCONNU` (404) pour un non-membre ou un membre déjà parti.
- L'accès est coupé par le contrôle de chaque requête (`partiLe` nul exigé) ; côté temps réel, `retirerDuGroupe` sort ses connexions du salon et lui envoie `groupe:retire`, déjà géré par l'app.
- App : dans l'onglet Plus, l'administrateur touche « Retirer » sur la ligne d'un autre membre, puis confirme dans une carte (même motif que la suppression d'une dépense, pas d'`Alert`). Les autres membres voient la liste à jour au prochain chargement, sans signal en direct.
- Limiteur par IP du retrait : même valeur que celui des ajouts, compteur séparé.

**Raison** : plus simple version qui couvre les critères, en réutilisant le contrôle d'accès et les signaux temps réel existants ; T02.6 et T01.2 pourront reprendre la pose de `partiLe` et le signal `surMembreRetire`.
