Décidé par l'agent (pilote auto)

# Ajouter un élément à la liste commune (T06.1, #28)

**Problème** : créer le modèle Élément (migration Prisma), l'endpoint d'ajout et le champ d'ajout ; l'ajout doit être visible par tous les membres. Pas de maquette pour cet écran.

**Choix retenus** :

- Table `ElementListe` (libellé de 120 caractères au plus, supprimée en cascade avec sa liste), **sans auteur** : aucune donnée personnelle de plus, donc ni export RGPD ni politique de confidentialité à changer. T06.2 et T06.5 n'en ont pas besoin.
- Contrat : `GET /groupes/:id/liste` gagne `elements` (du plus ancien au plus récent) ; `POST /groupes/:id/liste/elements` `{ libelle }` → 201 avec l'élément. Membres actifs seulement, 120 écritures par IP et par quart d'heure, 300 éléments au plus par liste (409 `LISTE_PLEINE`).
- Temps réel : événement `liste:modifiee` `{ groupeId }` au salon du groupe ; le client relit la liste par l'API (aucun contenu dans l'événement, l'API garde le contrôle d'accès). T06.2 et T06.5 le réutiliseront.
- Interface : champ « Nouvel élément » et bouton « Ajouter » en tête de l'écran de la liste, puis les éléments en lignes `ElementListe` ; composants existants uniquement.

**Raison** : interprétation la plus simple qui couvre les trois critères, et la plus sobre en données personnelles.
