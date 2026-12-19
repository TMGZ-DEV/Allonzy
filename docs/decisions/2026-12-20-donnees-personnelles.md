Décidé par l'agent (pilote auto)

# Données personnelles : liste, durées, export et suppression (T15.7)

**Données et durées de conservation**

| Donnée | Où | Durée |
|---|---|---|
| E-mail, mot de passe haché (bcrypt), pseudo, prénom, bio, photo de profil (`profils/<id>/` sur Garage) | `Utilisateur`, Garage | Vie du compte ; effacés à la suppression |
| Identités Google et Apple (identifiant `sub` seul, aucun jeton du fournisseur) | `IdentiteExterne` | Vie du compte ; supprimées à la suppression |
| Groupes, adhésions, dépenses, parts, messages | Base | Vie du groupe ; à la suppression du compte, gardés sous « Ancien membre » (comptes des autres justes) |
| Jetons de session | `JetonRafraichissement` | 30 jours au plus, révoqués à la suppression |
| Liens par e-mail | `JetonEmail` | 30 min (mot de passe) ou 24 h (adresse) ; supprimés à la suppression |
| Rapports de plantage (Sentry UE, IP non gardée) | Sentry | 30 jours (offre gratuite) |
| Sauvegardes de la base du serveur de développement | `~/backups/db/` | 14 jours |

**Choix retenus**
- Un seul texte de politique (`POLITIQUE_CONFIDENTIALITE`, `packages/shared`) affiché par l'écran `/confidentialite` de l'app (hors des piles public et connecté, ouvert depuis l'accueil et le profil) et par la page publique `GET /confidentialite` de l'API.
- Export : `GET /api/v1/profil/export`, fichier JSON en pièce jointe ; l'app le passe à la feuille de partage en texte (`Share`), sans nouvelle dépendance.
- Révocation : Apple exige de révoquer l'accès ; `DELETE /profil` répond 409 `REVOCATION_APPLE_REQUISE` à un compte relié à Apple, l'app iOS refait une connexion Apple et renvoie jeton et code. Android ne peut pas se connecter avec Apple : `sansRevocationApple` supprime quand même (le droit à l'effacement prime), l'accès se retire dans les réglages Apple. Google : nous ne gardons aucun jeton Google, rien à révoquer chez Google ; le lien est supprimé.
