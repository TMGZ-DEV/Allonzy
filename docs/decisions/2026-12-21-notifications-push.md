Décidé par l'agent (pilote auto)

# Service commun de notifications push (T11.0)

**Problème** : un seul service pour que les messages (T11.1) et les dépenses (T11.2) préviennent les membres, sans compte Expo (interdit à l'agent).

**Choix retenus**

- Envoi par l'API HTTP d'Expo Push avec `fetch`, sans SDK ni jeton d'accès Expo : un envoyeur injectable (`EnvoyeurPush`), simulé dans les tests. Jetons nettoyés sur `DeviceNotRegistered`, à l'envoi puis dans les reçus lus un quart d'heure après (minuterie en mémoire, perdue au redémarrage de l'API : `shortcut` assumé).
- Table `AppareilNotification` (jeton unique : un téléphone appartient au dernier compte connecté) et colonne `Membre.notificationsCoupees` : le réglage suit l'adhésion, propre à chaque membre.
- Retrait à la déconnexion par le corps de `POST /auth/deconnexion` (`jetonAppareil`, facultatif) plutôt que par une route authentifiée : marche même avec un jeton d'accès expiré, et ne retire que le téléphone du compte de la session, si elle est encore ouverte. L'app retient le jeton avant de l'envoyer, pour en demander le retrait même si l'enregistrement a échoué. Limites : déconnexion hors ligne ou session expirée, le téléphone reste au compte jusqu'au prochain compte connecté qui autorise les notifications (jeton unique), ou jusqu'au nettoyage par Expo. Suppression du compte : tous ses téléphones retirés.
- Autorisation demandée à la première ouverture d'un groupe (au plus une fois par lancement), jamais au démarrage ; déjà accordée, le jeton est envoyé à chaque ouverture de session.
- Contenu : `notifierGroupe` ne reçoit que le type et le groupe, et écrit lui-même le texte (nom du groupe, « Nouveau message » ou « Nouvelle dépense ») : T11.1/T11.2 ne peuvent pas y glisser un message ou un montant. Données jointes : type et identifiant du groupe.
- Retour d'un ancien membre : notifications rallumées, comme le rôle repart à « membre ».
- `version` de l'app passée à 0.2.0 : `expo-notifications` est un module natif.

**Non fait par l'agent** : `projectId` EAS et identifiants APNs/FCM (procédure : `docs/infra/notifications-push.md`). Sans `projectId`, l'app marche sans notifications.
