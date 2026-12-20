Décidé par l'agent (pilote auto)

# Calendrier commun : ajout d'une activité (T08.1, #43)

**Problème.** Le ticket demande un modèle « Événement » (migration), un endpoint de création, une vue calendrier et un formulaire, avec la reprise d'une proposition d'activité (T05.1).

**Choix retenus.**

- Table `ActiviteCalendrier` : titre (80), `date` (jour sans fuseau), `heure` texte « HH:MM » sans fuseau (heure locale du voyage, contrainte SQL), lieu et description facultatifs, auteur. Jour non borné aux dates du voyage (on prépare parfois la veille du départ).
- `POST /groupes/:id/activites` (membre actif, schéma Zod strict, 60 créations par IP et par quart d'heure) et `GET /groupes/:id/activites` dans l'ordre chronologique, sans pagination.
- Reprise d'une proposition faite seulement côté mobile : bouton « Ajouter au calendrier » sur chaque proposition, qui préremplit titre, lieu et description ; aucun lien gardé en base, la proposition reste.
- Mobile : vue « Calendrier » de l'onglet Agenda (déjà prévue), liste regroupée par jour plutôt qu'une grille mensuelle ; formulaire `nouvelle-activite/[id]`, date en JJ/MM/AAAA et heure en HH:MM (ou « 9h30 »), comme les autres saisies de date.
- Export RGPD : les activités de l'utilisateur y sont ajoutées, comme ses propositions.
- Pas de temps réel : la liste se relit à l'ouverture et en tirant pour rafraîchir.

**Raison.** Interprétation la plus simple des critères, sur le modèle des propositions d'activité ; l'heure sans fuseau évite tout décalage entre membres de fuseaux différents.
