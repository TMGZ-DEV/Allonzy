Décidé par l'agent (pilote auto)

# Centres d'intérêts du profil (T01.3, #4)

**Problème** : le ticket demande une liste prédéfinie de centres d'intérêts, sélection multiple modifiable, affichée sur le profil. Il suggère un modèle « Centre d'intérêt » relié aux utilisateurs (N-N).

**Choix retenu**

- La liste fixe (12 clés et libellés) vit dans `@allonzy/shared` (`CENTRES_INTERET`) ; la base garde seulement les clés, dans une colonne `Utilisateur.centresInteret TEXT[]` (migration `20261230090000_centres_interet`), au lieu d'une table et d'une table de liaison.
- Route à part `PUT /profil/centres-interet` (sélection complète, validée par Zod : clés connues, doublons retirés, ordre de la liste) : le contrat de `PUT /profil` déjà utilisé par le mobile ne change pas. `Profil` et `UtilisateurConnecte` gagnent le champ `centresInteret`.
- Effacés à la suppression du compte, inclus dans l'export ; la politique de confidentialité les cite.
- Mobile : carte « Centres d'intérêts » sur « Mon profil », puces à cocher (composant `Puces`, jetons existants : rayon `petit`, primaire pour une puce choisie).

**Raison** : une liste qui ne change qu'avec l'app n'a pas besoin de table ; la validation partagée suffit, et une seule colonne simplifie la suppression et l'export. Les autres membres ne voient pas encore ces centres : aucun critère ne le demande.
