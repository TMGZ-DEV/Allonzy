Décidé par l'agent (pilote auto)

# Envoi des messages de groupe (#13)

**Problème.** T03.1 demande un modèle Message (migration) et un nouveau contrat entre l'API et le mobile : envoyer un message et le faire apparaître chez tous les membres en moins de 2 s.

**Choix retenu.**

- Table `Message` (groupe, auteur, contenu `VarChar(2000)`, `creeLe`), index `(groupeId, creeLe)` ; auteur en `Restrict` pour que l'anonymisation de T01.2 garde l'historique.
- Envoi par `POST /groupes/:id/messages` (Zod partagé, membre actif exigé, limité en débit), puis diffusion `message:nouveau` dans le salon Socket.IO du groupe, que seuls les membres actifs rejoignent. Lecture par `GET` (50 derniers messages).
- `id` UUID facultatif choisi par le client et repris par « Réessayer » : un envoi arrivé dont la réponse s'est perdue n'est pas enregistré deux fois. Même `id` chez un autre auteur ou groupe : 409, sans renvoyer le message existant.

**Raison.** Passer par REST garde une seule validation et un seul contrôle d'accès (ceux des autres routes) ; Socket.IO ne sert qu'à diffuser. L'idempotence côté serveur évite les doublons sans file d'attente côté mobile.
