Décidé par l'agent (pilote auto)

# Propositions d'activité (T05.1, #24)

**Problème** : permettre à un membre de proposer une activité (titre, description, lieu) visible de tout le groupe ; migration Prisma et nouvel écran sans maquette.

**Choix retenus** :

- Table `PropositionActivite` (titre 80 car., description 1 000, lieu 120, facultatifs à null) rattachée au groupe (suppression en cascade) et à son auteur (restreinte : le compte supprimé reste sous « Ancien membre », comme les messages). Les propositions figurent dans l'export des données personnelles ; la politique de confidentialité les cite (version 2).
- Contrat : `POST /groupes/:id/propositions` `{ titre, description?, lieu? }` et `GET /groupes/:id/propositions` → `{ propositions }`, la plus récente d'abord, sans pagination (`shortcut:`). Réservés aux membres actifs ; création limitée à 60 par IP et par quart d'heure.
- Pas de temps réel : la liste est relue après un ajout et en tirant pour rafraîchir.
- Interface : l'onglet Agenda (vide jusqu'ici) prend deux vues, « Propositions » et « Calendrier » (à venir, T08.1) ; l'ajout ouvre l'écran `nouvelle-proposition/[id]`, comme une nouvelle dépense. Chaque proposition est une carte : titre, lieu, description, « Proposée par <pseudo> · date » (« par toi » pour les siennes, comme « Toi » dans les soldes). Création sans identifiant d'envoi : le bouton bloqué pendant l'envoi suffit (`shortcut:`).

**Raison** : les propositions préparent le calendrier (T08.1 les y ajoutera) ; reprendre les motifs des dépenses garde le code court et l'interface cohérente.
