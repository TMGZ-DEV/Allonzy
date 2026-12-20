Décidé par l'agent (pilote auto)

# Création du profil (T01.1, #2)

**Problème.** L'inscription crée déjà le compte avec un pseudo provisoire (`voyageur_…`) ; il faut savoir si le vrai profil a été créé, et où le créer dans l'app.

**Choix retenus.**

- Colonne `profilCreeLe` (nulle tant que le profil n'est pas créé) plutôt que reconnaître le pseudo provisoire, qu'un utilisateur pourrait choisir lui-même.
- `POST /api/v1/profil` (authentifié) : une seule fois, 409 `PROFIL_DEJA_CREE` ensuite (la modification relève de T01.6), 409 `PSEUDO_PRIS` si la clé en minuscules existe. `GET /auth/moi` gagne `prenom`, `bio` et `profilCree`.
- Pseudo : lettres latines accentuées comprises, chiffres, « - », « _ », normalisé en NFC. Les autres alphabets sont refusés : la contrainte `Utilisateur_pseudoCle_minuscules` compare `lower(pseudo)` (base en `en_US.utf8`) à la clé calculée en JS, identiques seulement pour ces lettres. 20 essais par IP et par quart d'heure.
- Navigation : tant que `profilCree` est faux, la partie connectée redirige vers `/creer-profil`. Après l'enregistrement, « Mon profil » s'ouvre au-dessus de « Mes groupes ». Si `/auth/moi` échoue (hors ligne), un écran « Réessayer » bloque l'accès ; la déconnexion reste possible partout.
- Comptes créés avant cette migration : `profilCreeLe` nul, ils repassent par la création (aucun vrai utilisateur encore).
- Photo : pas d'envoi pour l'instant, avatar à initiales (audit, décision « photo facultative »).

**Raison.** Interprétation la plus simple qui couvre les critères, sans toucher au contrat d'inscription déjà utilisé par le mobile.
