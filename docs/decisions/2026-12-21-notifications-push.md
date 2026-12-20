Décidé par l'agent (pilote auto)

# Service commun de notifications push (T11.0)

**Problème** : un seul service pour que les messages (T11.1) et les dépenses (T11.2) préviennent les membres, sans compte Expo (interdit à l'agent).

**Choix retenus**

- Envoi par l'API HTTP d'Expo Push avec `fetch`, sans SDK ni jeton d'accès Expo : un envoyeur injectable (`EnvoyeurPush`), simulé dans les tests. Jetons nettoyés sur `DeviceNotRegistered`, à l'envoi puis dans les reçus lus un quart d'heure après (minuterie en mémoire, perdue au redémarrage de l'API : `shortcut` assumé).
- Table `AppareilNotification` (jeton unique : un téléphone appartient au dernier compte connecté) et colonne `Membre.notificationsCoupees` : le réglage suit l'adhésion, propre à chaque membre.
- Retrait à la déconnexion par le corps de `POST /auth/deconnexion` (`jetonAppareil`, facultatif) plutôt que par une route authentifiée : marche même avec un jeton d'accès expiré, et ne retire que le téléphone du compte de la session. Suppression du compte : tous ses téléphones retirés.
- Autorisation demandée à la première ouverture d'un groupe (au plus une fois par lancement), jamais au démarrage ; déjà accordée, le jeton est envoyé à chaque ouverture de session.
- Contenu : `notifierGroupe` ne prend qu'un titre et un texte génériques, tronqués (60 et 120 caractères) ; les données jointes se limitent au type et à l'identifiant du groupe. Aux tickets T11.1/T11.2 de ne pas y mettre de texte de message ni de montant.
- `version` de l'app passée à 0.2.0 : `expo-notifications` est un module natif.

**Non fait par l'agent** : `projectId` EAS et identifiants APNs/FCM (procédure : `docs/infra/notifications-push.md`). Sans `projectId`, l'app marche sans notifications.
