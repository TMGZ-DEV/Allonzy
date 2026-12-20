# Format d'erreur de l'API

**Problème** : le mobile doit afficher toute erreur de l'API, y compris sous le champ fautif, sans deviner sa forme.

**Choix retenu** : toute réponse d'erreur a le même corps.
`{ "erreur": { "code": "VALIDATION", "message": "…", "idRequete": "…", "details": [{ "champ": "nom", "message": "…" }] } }`

- `code` : stable, en `MAJUSCULES_SNAKE` français ; c'est lui que le mobile lit, jamais `message`.
- `message` : phrase lisible ; générique pour une erreur 500, sans détail interne.
- `idRequete` : relie la réponse aux journaux du serveur.
- `details` : facultatif, seulement sur une erreur de validation Zod (400 `VALIDATION`), un élément par champ.
- Statuts : 400 entrée invalide, 401 non connecté, 403 interdit, 404 introuvable, 409 conflit, 413 corps trop gros, 429 trop de requêtes, 500 erreur interne ; tout autre 4xx donne `REQUETE_INVALIDE`.

**Raison** : un seul format simple, en français, déjà posé par le squelette de #79 ; #79 et #83 y ajoutent `details` et placent le type `CorpsErreur` dans `packages/shared/`.
