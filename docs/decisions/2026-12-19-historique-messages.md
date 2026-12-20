Décidé par l'agent (pilote auto)

# Historique paginé de la messagerie (#14)

**Problème.** T03.2 demande de remonter tout l'historique d'un groupe ; `GET /groupes/:id/messages` ne rendait que les 50 derniers messages. Le contrat déjà utilisé par le mobile doit changer.

**Choix retenu.**

- Pagination par curseur : `GET /groupes/:id/messages?avant=<id d'un message>` rend les 50 messages qui le précèdent (tri par instant puis identifiant). La réponse gagne `plusAnciens: boolean`. Paramètre validé par Zod partagé (`schemaLectureMessages`, strict) ; curseur cherché dans le groupe vérifié, sinon 404 `MESSAGE_INTROUVABLE`. Lecture limitée à 1 800 pages par IP et par quart d'heure.
- Mobile : `useInfiniteQuery` sur la même clé de cache ; le temps réel ajoute à la page la plus récente. Les anciens se chargent en remontant la liste, ou par le lien « Messages précédents » en haut (utile au lecteur d'écran) ; échec : « Réessayer ».

**Raison.** Un curseur ne décale ni ne double rien quand des messages arrivent entre deux pages, contrairement à un décalage (`offset`). Le changement de contrat est additif : l'appel sans paramètre rend toujours les derniers messages.
