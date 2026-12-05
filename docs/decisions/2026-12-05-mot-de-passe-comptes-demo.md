Décidé par l'agent (pilote auto)

# Mot de passe des comptes de démonstration (#121)

**Problème.** Les comptes du seed doivent pouvoir se connecter, avec un mot de passe connu de l'équipe seulement, absent du README public et du dépôt.

**Choix retenu.** Le seed lit le mot de passe commun dans la variable `SEED_MOT_DE_PASSE` (`apps/api/.env`, non versionné), 12 caractères au moins, et refuse de tourner sans elle ou hors de `NODE_ENV=development|test`. Il est haché avec bcrypt (coût de l'API) et réappliqué à chaque lancement. L'équipe se le transmet hors du dépôt.

**Raison.** Aucune valeur à cacher dans le code ; changer le mot de passe se fait en relançant le seed. La production démarre avec `NODE_ENV=production` (exigé par `config.ts`) : le seed y est refusé.

**Écarté.** Mot de passe aléatoire affiché à chaque lancement (oblige à le repartager à chaque fois) ; garde-fou sur l'hôte de la base (l'hébergement de production n'est pas encore choisi, T16.1).
