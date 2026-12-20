Décidé par l'agent (pilote auto)

# Trier les photos de la galerie (T07.7, #39)

**Problème** : trier la galerie par date d'ajout ou par auteur, dans les deux ordres, et garder le choix pendant la session. Le contrat `GET /groupes/:id/photos` est déjà utilisé par le mobile.

**Choix retenus** :

- Tri côté serveur : paramètres facultatifs `tri` (`date` | `auteur`) et `ordre` (`desc` | `asc`), schéma Zod strict partagé ; sans paramètre, l'ordre reste celui d'avant (plus récentes d'abord) : l'ancien client n'est pas cassé. Le serveur garde la limite des 500 premières photos : trier côté client aurait faussé le tri au-delà.
- Par auteur : pseudo, puis identifiant de l'auteur (deux pseudos égaux ne se mélangent pas), puis les plus récentes d'abord. Pas de migration.
- Mobile : deux `Segments` existants (« Date d'ajout | Auteur », puis « Plus récentes | Plus anciennes » ou « A → Z | Z → A ») ; changer de critère reprend son ordre naturel.
- « Session » : le choix vit en mémoire, le même pour tous les groupes, jusqu'à la déconnexion ou la fermeture de l'app ; rien n'est écrit sur le téléphone.
