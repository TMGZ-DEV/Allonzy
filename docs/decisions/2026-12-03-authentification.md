Décidé par l'agent (pilote auto)

# Authentification par e-mail et jetons (#81)

**Problème** : la skill `securite` laisse à ce ticket la durée de vie des jetons et le renouvellement ; le critère « ne pas révéler si un e-mail existe » vaut aussi pour l'inscription, sans service d'e-mail pour la vérifier.

**Choix retenu**
- Mot de passe : bcrypt coût 12 (`bcryptjs`, sans module natif), 10 caractères minimum, 72 octets maximum (au-delà, bcrypt tronque).
- Jeton d'accès JWT HS256 (`jose`, algorithme imposé) de 15 min, gardé en mémoire par le mobile. Jeton de rafraîchissement opaque de 30 jours, haché SHA-256 en base, dans `expo-secure-store` côté mobile ; chaque renouvellement le remplace, et la réutilisation d'un ancien révoque toute la session (famille). Déconnexion : famille révoquée.
- Inscription : réponse 202 identique que l'e-mail soit libre ou pris ; le mobile enchaîne sur la connexion, qui échoue avec un message vague si le compte appartient à quelqu'un d'autre. La maquette (« Cet e-mail est déjà utilisé », « 8 caractères minimum ») est écartée sur ces deux points.
- Pseudo provisoire `voyageur_xxxxxxxxxx` à l'inscription ; le vrai pseudo sera choisi à la création du profil (T01.1, #2).
- Limites (`express-rate-limit`, en mémoire) : connexion 20 par IP et 5 échecs par compte en 15 min, inscription 10 par IP et par heure, renouvellement 60 par IP en 15 min.

**Raison** : le plus sûr sans service externe, avec des bibliothèques sans compilation native.
