Décidé par l'agent (pilote auto)

# Connexion Apple (T15.2, #123)

**Problème.** Se connecter avec Apple comme avec Google, accepter l'e-mail masqué, garder le prénom qu'Apple ne donne qu'une fois, et révoquer l'accès Apple à la suppression du compte, sans compte Apple Developer disponible pour tester.

**Choix retenus.**

- Même chemin que Google (`IdentiteExterne`, fournisseur APPLE) : `POST /api/v1/auth/apple { jetonIdentite, prenom }`, jeton vérifié par `jose` (RS256, clés d'Apple, émetteur, audience parmi `APPLE_CLIENT_IDS`, expiration). Mêmes règles : compte sans mot de passe, 409 si l'e-mail appartient à un autre compte (fusion : #124), pas de `nonce` (même raccourci que Google).
- E-mail exigé seulement à la création ; ensuite le `sub` suffit. Le prénom est gardé dans `prenom` à la création, ignoré ensuite ; l'écran de création du profil le préremplit.
- Révocation sans garder aucun jeton Apple en base (le plus sûr) : à la suppression, l'app refait une connexion Apple ; l'API vérifie que ce compte Apple est bien celui de l'utilisateur, échange le code d'autorisation (secret client ES256 signé par la clé `.p8`, `APPLE_CLE_ID` et `APPLE_CLE_PRIVEE` avec `APPLE_TEAM_ID`), révoque le jeton obtenu puis délie l'identité. `ServiceAuth.revoquerApple` est prête et testée ; la route de suppression (#3) l'appellera.
- Mobile : `expo-apple-authentication` (paquet Expo gratuit), bouton natif d'Apple (charte respectée), iOS seulement.

**Raison.** Interprétation la plus simple qui couvre les critères ; les tests utilisent des jetons et un serveur Apple simulés, le test réel attend le compte Apple Developer.
