Décidé par l'agent (pilote auto)

# Mes groupes (T02.5, #55)

**Problème** : « terminé » dépend du jour, donc du fuseau de l'utilisateur ; la maquette montre aussi le nombre de membres et un bouton « Rejoindre avec un lien » que le ticket ne demande pas.

**Choix retenu** :

- `GET /groupes` renvoie les groupes où l'utilisateur est membre actif (`Groupe[]`, par date de début) ; l'app les classe avec `classerGroupes` (partagé) selon le jour local de l'appareil. Un voyage reste « en cours » jusqu'à la fin de son dernier jour ; les terminés vont du plus récent au plus ancien.
- Ligne de groupe : nom, puis « destination · période » (« Les Arcs, France · 15 – 17 janv. 2027 »). Pas de nombre de membres (hors critères).
- État vide : « Aucun voyage pour l'instant » invite à créer un groupe ou à ouvrir le lien d'invitation reçu ; pas de bouton « Rejoindre avec un lien », faute d'écran pour coller un lien (à prévoir dans un ticket).
- Le bouton « Ouvrir un groupe d'exemple » disparaît : la liste le remplace.

**Raison** : le serveur ne connaît pas le fuseau de l'appareil ; garder le contrat simple et le classement testable hors réseau.
