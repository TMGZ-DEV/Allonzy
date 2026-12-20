Décidé par l'agent (pilote auto)

# Sécurité de base de l'API (#83)

**Problème** : protéger l'API contre les attaques courantes sans gêner l'application native.

**Choix retenus**

- `helmet` avec ses réglages par défaut (l'API ne sert que du JSON).
- CORS : liste d'origines exactes dans `CORS_ORIGINES` (vide par défaut, `*` refusé), sans `credentials` puisque les jetons passent par l'en-tête `Authorization`. Une requête portant un en-tête `Origin` non listé est refusée en 403 : CORS seul n'empêche que la lecture de la réponse. L'app native n'envoie pas d'`Origin` et n'est pas concernée.
- Corps JSON seulement, 100 ko au plus (413 au-delà) ; les photos passeront par des URL présignées.
- Entrées : `entrees(req, { corps, params, requete })` est la seule lecture admise ; une partie sans schéma doit être vide (paramètre de requête inattendu = 400, contrat à respecter par le mobile). Une règle ESLint interdit `.body`, `.params` et `.query` ailleurs dans `apps/api/src`, sauf deux dérogations commentées : la clé du limiteur de connexion et `exigerMembre` (`:groupeId` validé seul ; les routes de groupe déclarent donc un schéma `params`).
- Logs : mots de passe, empreintes et jetons masqués (`[masqué]`) à la racine et un niveau plus bas ; erreurs journalisées sans leur message (type, code, pile).

**Raison** : le plus sûr parmi les options simples, vérifiable par des tests et par le lint.
