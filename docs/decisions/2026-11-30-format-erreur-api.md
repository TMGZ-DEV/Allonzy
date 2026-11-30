# Format d'erreur de l'API

**Problème** : le mobile doit afficher toute erreur de l'API, y compris sous le champ fautif, sans deviner sa forme.

**Choix retenu** : toute réponse d'erreur a le même corps.
`{ "erreur": { "code": "VALIDATION", "message": "…", "idRequete": "…", "details": [{ "champ": "nom", "message": "…" }] } }`
- `code` : stable, en `MAJUSCULES_SNAKE` français ; c'est lui que le mobile lit, jamais `message`.
- `message` : phrase lisible ; générique pour une erreur 500, sans détail interne.
- `idRequete` : relie la réponse aux journaux du serveur.
- `details` : seulement sur une erreur de validation Zod (400), un élément par champ.
- Statuts : 400 entrée invalide, 401 non connecté, 403 interdit, 404 introuvable, 409 conflit, 413 corps trop gros, 429 trop de requêtes, 500 erreur interne.

**Raison** : un seul format simple, en français ; le type vit dans `packages/shared/` pour être partagé.
