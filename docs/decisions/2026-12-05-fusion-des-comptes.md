Décidé par l'agent (pilote auto)

# Un seul compte quelle que soit la méthode de connexion (T15.3, #124)

**Problème.** Retrouver le même compte avec Google, Apple ou l'e-mail, sans permettre à quelqu'un de s'emparer d'un compte via une adresse qu'il ne possède pas.

**Choix retenus.**

- Schéma : la table `IdentiteExterne` (#122) et le mot de passe facultatif existaient déjà. Ajout de `Utilisateur.emailVerifieLe` (renseigné à la création par Google ou Apple ; rempli par la migration pour les comptes déjà créés ainsi ; pour un compte e-mail, par le lien de T15.6) et d'un index unique `(utilisateurId, fournisseur)`.
- Fusion automatique à la connexion Google ou Apple seulement si le fournisseur certifie l'e-mail **et** si le compte existant a `emailVerifieLe`. Sinon, 409 `COMPTE_EXISTANT` qui nomme la méthode d'origine (mot de passe, Google ou Apple).
- Jamais un second compte du même fournisseur sur un compte (cas d'une adresse réattribuée chez le fournisseur) : refus 409 sans lister les méthodes. Fusion faite dans une transaction qui verrouille le compte.
- Compromis à revoir par Tomicho : la fusion repose sur l'e-mail ; une adresse réattribuée chez l'autre fournisseur (domaine repris) ouvrirait le compte de l'ancien titulaire. Parade possible : notifier le compte à chaque fusion (après T15.5).
- Aucune route ne pose de mot de passe sur un compte existant : l'inscription par e-mail ne touche pas un compte existant ; seul le lien envoyé à l'adresse (T15.6) le permettra.
- Pas de fusion depuis la connexion par e-mail vers un compte Google/Apple : elle passera par T15.6 (vérification puis mot de passe).

**Raison.** Option la plus sûre : tant que T15.6 n'existe pas, aucun compte e-mail n'est vérifié, donc aucune fusion ne peut toucher un compte par mot de passe.
