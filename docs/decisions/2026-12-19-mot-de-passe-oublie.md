Décidé par l'agent (pilote auto)

# Mot de passe oublié et vérification de l'adresse (#127)

**Problème** : liens à usage unique par e-mail (réinitialisation 30 min, vérification à l'inscription), sans révéler les comptes, et fermeture de toutes les sessions au changement de mot de passe, alors que le jeton d'accès (JWT, 15 min) est sans état.

**Choix retenus**

- Table `JetonEmail` (objet, empreinte SHA-256, adresse visée, expiration, usage) : jeton de 32 octets jamais stocké ; un lien ne vaut plus si l'adresse du compte a changé ; utiliser un lien consomme les autres liens du même objet.
- Les liens mènent à des pages web servies par l'API (`/compte/mot-de-passe`, `/compte/verifier-email`, sous `URL_LIENS`) avec un formulaire : marche sans l'app installée ni lien universel (Expo Go), et un scanner de messagerie qui ouvre l'URL ne grille pas le lien (consommé seulement par POST). Jeton en query string : jamais journalisée par l'API (à exclure aussi des journaux d'un futur proxy), `Referrer-Policy: no-referrer` (helmet). Sans `URL_LIENS` : routes en 503, aucun e-mail.
- `POST /auth/mot-de-passe-oublie` répond 202 aussitôt, même message ; recherche et envoi en arrière-plan (même durée de réponse). Limites : 10 par heure par IP, 3 par heure par adresse.
- Fermeture des sessions : jetons de rafraichissement révoqués et colonne `Utilisateur.sessionsDepuis` ; `JetonsAcces` reçoit un contrôle de session (une lecture du compte par requête authentifiée, HTTP et Socket.IO) qui refuse aussi les comptes supprimés ; les connexions Socket.IO de l'utilisateur sont coupées. Écart assumé : `iat` est en secondes, un jeton émis dans la même seconde que la réinitialisation passe encore.
- Utiliser un lien de réinitialisation vaut vérification de l'adresse ; un compte Google ou Apple y gagne un mot de passe (prévu par #124).
- Confirmer l'adresse exige aussi le mot de passe du compte : sinon un intrus inscrit avec l'adresse d'autrui ferait vérifier son compte par la victime, puis hériterait de la fusion Google ou Apple. La victime reprend le compte par « mot de passe oublié ».
- Pages publiques montées avant le contrôle d'origine (formulaires envoyés avec l'en-tête Origin de la page) : aucune ne s'appuie sur une session, pas de risque de CSRF.
- Pas de route « renvoyer la vérification » : un lien perdu se remplace par « mot de passe oublié ».
