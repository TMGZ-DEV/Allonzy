Décidé par l'agent (pilote auto)

# Envoi des e-mails (T15.5, #126)

**Problème.** L'API doit pouvoir envoyer des e-mails (vérification d'adresse, mot de passe oublié) sans jamais en envoyer en local ni dans les tests, et sans clé dans le dépôt.

**Choix retenus.**

- Prestataire : **Resend**, par son API HTTP appelée avec `fetch` (aucune dépendance ajoutée). Suivi des ouvertures et des clics désactivé par défaut (Brevo l'active par défaut), domaine en région UE (eu-west-1), offre gratuite suffisante (100 e-mails par jour). SMTP écarté : il demande `nodemailer` et un prestataire de toute façon.
- Interface `Expediteur` à deux transports : `capture` par défaut (mémoire, fichiers en option) et `resend`. `resend` est refusé avec `NODE_ENV=test` ; en production sans Resend, simple avertissement, car le serveur de développement tourne en `NODE_ENV=production`.
- Modèles en français, texte et HTML simple : aucune image, seul le lien d'action (http(s) vérifié), prénom échappé.
- Journal : adresse masquée et sujet, jamais le contenu (liens à usage unique) ; erreurs de Resend réduites au statut HTTP.
- Compte Resend et DNS (SPF, DKIM, DMARC) : non faits par l'agent (compte externe, domaine pas encore acheté, #132) ; étapes dans `docs/infra/envoi-emails.md`.

**Raison.** Le plus simple qui couvre les critères sans dépendance, avec le choix le plus sûr pour la vie privée.
