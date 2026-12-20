Décidé par l'agent (pilote auto)

# Données personnelles : liste, durées, export et suppression (T15.7)

**Données et durées de conservation**

| Donnée                                                                                                 | Où                      | Durée                                                                                                 |
| ------------------------------------------------------------------------------------------------------ | ----------------------- | ----------------------------------------------------------------------------------------------------- |
| E-mail, mot de passe haché (bcrypt), pseudo, prénom, bio, photo de profil (`profils/<id>/` sur Garage) | `Utilisateur`, Garage   | Vie du compte ; effacés à la suppression                                                              |
| Identités Google et Apple (identifiant `sub` seul, aucun jeton du fournisseur)                         | `IdentiteExterne`       | Vie du compte ; supprimées à la suppression                                                           |
| Groupes, adhésions, dépenses, parts, messages                                                          | Base                    | Vie du groupe ; à la suppression du compte, gardés sous « Ancien membre » (comptes des autres justes) |
| Liste personnelle (T06.4)  | `ElementPersonnel` | Vie du compte ; supprimée à la suppression |
| Jetons de session                                                                                      | `JetonRafraichissement` | 30 jours sans utilisation (rotation), révoqués à la suppression                                       |
| Liens par e-mail                                                                                       | `JetonEmail`            | 30 min (mot de passe) ou 24 h (adresse) ; supprimés à la suppression                                  |
| Rapports de plantage (Sentry UE, IP non gardée)                                                        | Sentry                  | 30 jours (offre gratuite)                                                                             |
| Sauvegardes de la base du serveur de développement                                                     | `~/backups/db/`         | 14 jours                                                                                              |

**Choix retenus**

- Un seul texte de politique (`POLITIQUE_CONFIDENTIALITE`, `packages/shared`) affiché par l'écran `/confidentialite` de l'app (hors des piles public et connecté, ouvert depuis l'accueil et le profil) et par la page publique `GET /confidentialite` de l'API.
- Export : `GET /api/v1/profil/export` (10 par heure et par IP), fichier JSON en pièce jointe ; l'app l'écrit dans son cache et l'ouvre dans la feuille de partage (`expo-file-system`, `expo-sharing` ajoutés, modules Expo officiels).
- Révocation : Apple exige de révoquer l'accès ; `DELETE /profil` répond 409 `REVOCATION_APPLE_REQUISE` à un compte relié à Apple, l'app iOS refait une connexion Apple et renvoie jeton et code. Android ne peut pas se connecter avec Apple : `sansRevocationApple` supprime quand même (le droit à l'effacement prime), l'accès se retire dans les réglages Apple. Google : nous ne gardons aucun jeton Google, rien à révoquer chez Google ; le lien est supprimé.

**Compromis à revoir par Tomicho**

- `sansRevocationApple` est accepté sans contrôle : n'importe quel client peut sauter la révocation (le droit à l'effacement passe avant). Plus strict : le refuser et offrir un autre chemin (lien par e-mail).
- Sans clé de révocation (`APPLE_CLE_ID`, `APPLE_CLE_PRIVEE`), un compte Apple est seulement délié, avec un avertissement au démarrage. À configurer avant la publication (#133) ; pas imposé au démarrage, le serveur de développement tournant en `NODE_ENV=production`.
- La politique n'a pas encore d'adresse de contact ni de responsable : à fixer avec le domaine de production (#132) avant la publication.
- Photos de groupe (T07.1) : pas encore de table ; elles resteront avec le groupe, comme les messages.
