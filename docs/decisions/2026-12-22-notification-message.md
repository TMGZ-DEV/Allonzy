Décidé par l'agent (pilote auto)

# Notification d'un nouveau message (T11.1)

**Problème** : chaque message envoyé prévient tout le groupe ; une conversation animée, ou un membre malveillant, ferait sonner les téléphones des centaines de fois et userait le quota d'envoi Expo commun.

**Choix retenus**

- Au plus une notification de message par membre et par groupe toutes les 30 secondes. Le texte est générique (« Nouveau message ») : la première prévient déjà des suivants. Contrepartie : si le membre lit puis ferme l'app, un message arrivé dans ces 30 secondes ne sonne pas. Compteur en mémoire, propre à un processus (`shortcut` assumé).
- Envoi lancé après l'enregistrement, sans attendre Expo : le message part même si les notifications échouent.
- Réinitialiser le mot de passe retire les téléphones du compte, comme elle ferme ses sessions.
- Toucher la notification ouvre l'app, pas la conversation : absent des critères du ticket.
