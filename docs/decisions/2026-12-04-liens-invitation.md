Décidé par l'agent (pilote auto)

# Liens d'invitation (#119)

**Problème** : un lien d'invitation doit ouvrir l'app (ou une page de repli), survivre à la création du compte, valoir 7 jours et être refusé s'il est expiré ou remplacé.

**Choix retenus**

- Code de 16 octets aléatoires en base64url (128 bits) ; la base n'en garde que l'empreinte SHA-256, comme les jetons de rafraîchissement. Le lien n'est montré qu'à sa création : pour le revoir, l'administrateur en génère un nouveau (l'ancien est alors refusé).
- Table `Invitation` avec historique : `remplaceLe` distingue un lien régénéré d'un lien inconnu (messages 404 `INVITATION_INCONNUE`, 410 `INVITATION_REGENEREE`, 410 `INVITATION_EXPIREE`) ; un index partiel garantit un seul lien actif par groupe.
- Routes : `POST /groupes/:groupeId/invitation` (administrateur seulement) et `POST /invitations/:code/accepter` (connecté), limitées en débit. Accepter rejoint directement le groupe, sans écran de confirmation (risque accepté : un lien ouvert sans le lire fait rejoindre un groupe). Un ancien membre est refusé (409 `ANCIEN_MEMBRE`) : le schéma ne distingue pas encore un départ d'une exclusion, et un exclu ne doit pas revenir avec un lien gardé ; l'administrateur le rajoute (#9).
- Page de repli et fichiers `/.well-known` servis par l'API, sans lecture de la base (ouvrir un lien ne révèle rien du groupe).
- Mobile : route `/invitation/[code]` ; sans session ou sans profil, le code est gardé dans le stockage sécurisé (effacé à la déconnexion), puis la partie connectée y ramène une fois le profil créé.

**Raison** : l'option la plus sûre (code haché, rien de public) et la plus simple qui couvre les critères ; l'aperçu du groupe avant d'accepter et l'écran d'invitation de l'administrateur relèvent de #9.
