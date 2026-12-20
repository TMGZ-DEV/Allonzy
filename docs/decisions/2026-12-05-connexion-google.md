Décidé par l'agent (pilote auto)

# Connexion Google (T15.1, #122)

**Problème.** Se connecter avec Google sans mot de passe, avec les mêmes jetons de session que l'e-mail, sans attendre la fusion des comptes (#124).

**Choix retenus.**

- Table `IdentiteExterne` (fournisseur GOOGLE ou APPLE, `sujet` = `sub` du jeton, unique par fournisseur) plutôt qu'une colonne sur `Utilisateur` : #123 et #124 la réutilisent.
- `POST /api/v1/auth/google { jetonIdentite }` : jeton vérifié par `jose` (RS256 seul, clés publiques de Google, émetteur, audience parmi `GOOGLE_CLIENT_IDS`, expiration, `email_verified`), aucune nouvelle dépendance côté API. Mêmes jetons que `/auth/connexion`, même limite par IP.
- Premier passage : compte sans mot de passe avec l'e-mail de Google et un pseudo provisoire ; l'app enchaîne sur `creer-profil`.
- E-mail déjà pris par un compte non relié : refus 409 `COMPTE_EXISTANT`, sans lien automatique (choix le plus sûr en attendant #124 : les e-mails des comptes par mot de passe ne sont pas encore vérifiés).
- Pas de `nonce` vérifié : un jeton d'identité volé resterait rejouable jusqu'à son expiration (1 h) ; risque faible (HTTPS, audience imposée), à revoir avec #124. Clés de Google injoignables : 503.
- Mobile : `expo-auth-session` (paquet Expo, sans compte ni service payant), code PKCE échangé par l'app pour attraper les erreurs ; bouton masqué sans identifiant client pour la plateforme.

**Raison.** Interprétation la plus simple qui couvre les critères et prépare #123/#124 sans trancher la fusion.
