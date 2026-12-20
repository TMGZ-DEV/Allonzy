Décidé par l'agent (pilote auto)

# Remboursements effectués (T04.7, #60)

**Problème** : marquer un remboursement comme fait demande une nouvelle table et une nouvelle route, et il faut éviter qu'un double appui inverse la dette.

**Choix retenus** :

- Table `Remboursement` (de, à, montant, devise du groupe, auteur du marquage) ; dans les soldes, un remboursement compte comme une dépense de celui qui rembourse dont le bénéficiaire est le seul participant. Le coût total du voyage ne l'inclut pas.
- `POST /groupes/:groupeId/remboursements` `{ deId, aId, montantCentimes }`, réservé à `deId` ou `aId` (403 sinon), tous deux membres du groupe, même partis (422 sinon).
- Le montant ne dépasse ni la dette de `deId` ni la créance de `aId` (409 `REMBOURSEMENT_TROP_ELEVE`) ; les remboursements d'un groupe sont sérialisés par un verrou sur la ligne du groupe. Un remboursement partiel est permis par l'API ; l'app ne propose que le virement entier.
- Pas d'annulation d'un remboursement dans ce ticket. Les remboursements entrent dans l'export des données personnelles et restent après la suppression d'un compte, comme les dépenses.
- « Comptes soldés » s'affiche en tête des soldes quand tous valent zéro.

**Raison** : le plus simple qui couvre les critères, avec le choix le plus sûr (pas de dette inversée, pas de marquage par un tiers).
