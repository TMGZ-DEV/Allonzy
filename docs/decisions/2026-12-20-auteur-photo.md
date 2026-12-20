Décidé par l'agent (pilote auto)

# Auteur et date d'une photo de la galerie (T07.2, #34)

**Problème** : afficher le pseudo de l'auteur et la date d'ajout sur le « détail de la photo », alors que la galerie (T07.1) n'avait qu'une grille, et que le contrat `PhotoGalerie` est déjà lu par le mobile.

**Choix retenus** :

- `PhotoGalerie` gagne `auteur: { utilisateurId, pseudo }` (ajout, pas de rupture), même forme que `Proposition.auteur` ; `creeLe` sert de date d'ajout. Rien d'autre de l'auteur n'est lu (`select` explicite). Pas de cas « Ancien membre » : les photos d'un compte supprimé sont effacées avec lui. Un membre parti du groupe garde ses photos dans la galerie, sous son pseudo actuel.
- Vue détaillée : une fenêtre modale (`Modal` de React Native) ouverte en touchant une photo de la grille, plutôt qu'une nouvelle route : aucune navigation à changer ni requête de plus, la photo est déjà chargée.
- Texte : « Ajoutée par sam » (« toi » pour ses propres photos, comme les propositions), puis « Ajoutée aujourd'hui à 14:05 » ou « Ajoutée le 13 avr. à 18:02 ».

**Raison** : le plus petit changement qui couvre les deux critères, en reprenant les motifs existants.
