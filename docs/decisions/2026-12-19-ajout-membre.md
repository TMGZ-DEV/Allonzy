Décidé par l'agent (pilote auto)

# Ajouter un membre à un groupe (#9)

**Problème.** Le lien d'invitation (7 jours, régénérable, compte créé puis groupe rejoint) existait déjà (T14.4). Restaient l'ajout d'un compte existant par pseudo, l'écran d'invitation et l'affichage immédiat du groupe chez le membre ajouté.

**Choix retenus.**

- `POST /groupes/:groupeId/membres { pseudo }`, réservé à l'administrateur, limité à 30 essais par IP et par quart d'heure et à 100 par compte et par jour. Seuls les comptes au profil créé et non supprimés sont trouvés (404 sinon) ; membre actif : 409 `DEJA_MEMBRE`.
- Ancien membre (parti ou retiré) : l'administrateur peut le rajouter ; il revient comme simple membre, jamais avec son ancien rôle.
- « Voit immédiatement » : l'API émet `groupe:ajoute` vers toutes les connexions du membre ajouté ; l'app relit « Mes groupes ». La liste elle-même viendra avec T02.5 (#55).
- Navigation : écran empilé `/inviter/[id]`, ouvert depuis l'onglet Plus (un onglet caché aurait gardé la barre d'onglets). Le bouton est visible de tous, faute de rôle connu côté app (pas encore de `GET /groupes/:id`) : l'API refuse un simple membre et l'écran affiche le refus.

**Compromis.** L'ajout se fait sans accord de la personne et le 404 révèle qu'un pseudo existe : c'est ce que demande le ticket, freiné par les limites. Plus sûr plus tard : invitation à accepter, ou réglage « ne pas m'ajouter sans accord ».

**Raison.** Interprétation la plus simple des critères, sans migration ; les droits restent vérifiés côté serveur.
