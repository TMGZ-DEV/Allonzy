Décidé par l'agent (pilote auto)

# Modification du profil : avatar, route et écran (T01.6, #54)

**Problème.** Le ticket demande d'afficher et de modifier « pseudo, prénom, bio et avatar », mais aucune photo de profil n'existe (pas de champ en base, stockage des photos réservé à la galerie T07).

**Choix retenus.**

- L'avatar reste celui à initiales du pseudo : il change avec le pseudo. Une photo de profil demanderait un ticket à part (champ en base, envoi vers Garage, URL présignée).
- `GET /profil` lit le profil, `PUT /profil` le remplace en entier avec le schéma de la création (`schemaModificationProfil`) : un prénom ou une bio absents sont effacés. Même limite d'essais par IP que la création, partagée, pour freiner le test des pseudos pris.
- « Prochain affichage » des autres membres : les listes de membres lisent le pseudo en base ; leur cache mobile (30 s) suffit, sans événement temps réel.
- Mobile : un mode édition sur l'écran « Mon profil » (pas de nouvelle route, donc pas de changement de navigation). Le formulaire est commun avec la création (`FormulaireProfil`).

**Raison.** Interprétation la plus simple qui couvre les critères, sans migration ni nouvelle surface d'attaque sur les fichiers.
