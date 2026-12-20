Décidé par l'agent (pilote auto)

# Ajout des disponibilités (T09.1, #46)

**Problème.** Le ticket demande un modèle `Disponibilite` (migration), une route d'ajout et une sélection de jours « sur le calendrier », sans maquette de cet écran.

**Choix retenu.**

- Table `Disponibilite` (groupe, membre, `debut` et `fin` en `DATE`, bornes incluses ; contrainte SQL `fin >= debut`). Un seul jour : `debut = fin`. Chevauchements permis : T09.3 comptera des membres distincts par jour.
- `POST` et `GET /groupes/:groupeId/disponibilites`, membres actifs seulement ; la liste n'inclut pas les membres partis. 100 disponibilités au plus par membre et par groupe (409), 60 ajouts par IP et par quart d'heure.
- Suppression de compte : ses disponibilités sont effacées (personnelles, sans usage après son départ) ; elles figurent dans l'export des données personnelles.
- Mobile : entrée « Disponibilités » dans l'onglet Plus, comme le prévoit `docs/design/maquettes/navigation.md`. Saisie « Du » et « Au (facultatif) » en JJ/MM/AAAA, comme les autres formulaires, et liste regroupée par membre (les miennes d'abord).

**Raison.** Interprétation la plus simple qui couvre les critères : pas de sélecteur de dates dans l'application ni de nouvelle dépendance. Une grille mensuelle cliquable pourra remplacer la saisie quand T09.3 affichera les créneaux.
