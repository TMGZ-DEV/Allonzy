# Envoi des e-mails

L'API envoie ses e-mails (vérification d'adresse, réinitialisation du mot de passe) par **Resend**, ou les capture sans rien envoyer. Choix : [fiche de décision](../decisions/2026-12-05-envoi-emails.md). Code : `apps/api/src/emails/`.

## Modes (`EMAIL_TRANSPORT`)
- `capture` (défaut, seul admis avec `NODE_ENV=test`) : rien ne part. Les e-mails restent en mémoire (lus par les tests) et, si `EMAIL_DOSSIER_CAPTURE` est donné, sont écrits un par fichier texte (lisible par son seul propriétaire ; `.emails/` est ignoré par Git ; refusé avec `NODE_ENV=production`, les fichiers portant des liens à usage unique). Le journal ne cite que l'adresse masquée et le sujet. En production, rien n'est gardé en mémoire.
- `resend` : envoi par l'API HTTP de Resend ; exige `EMAIL_EXPEDITEUR` et `RESEND_API_KEY`. En production sans Resend, l'API démarre mais journalise un avertissement : aucun e-mail ne part.

## Mise en service (à faire par Tomicho, compte hors du dépôt)
1. Créer un compte Resend (offre gratuite : 3 000 e-mails par mois, 100 par jour).
2. Ajouter le domaine d'envoi (celui de la production, pas encore acheté : #132 ; `allonzy.app` ci-dessous n'est qu'un exemple) en **région eu-west-1** (Irlande, données dans l'UE).
3. Chez le registraire du domaine, créer les enregistrements DNS affichés par Resend, puis cliquer sur « Verify » :
   - **SPF** : `MX` et `TXT` (`v=spf1 include:amazonses.com ~all`) sur le sous-domaine `send` ;
   - **DKIM** : `TXT` `resend._domainkey` (clé publique fournie par Resend) ;
   - **DMARC** (conseillé) : `TXT` `_dmarc` = `v=DMARC1; p=none;`, à durcir (`quarantine`) une fois les envois vérifiés.
4. Dans les réglages du domaine, laisser **désactivés** le suivi des ouvertures et des clics (désactivés par défaut) : les modèles ne doivent porter aucun lien de suivi.
5. Créer une clé d'API à droit **Sending access** limité à ce domaine. La mettre dans `serveur/.env` (`API_RESEND_API_KEY`), jamais dans le dépôt ; une clé exposée est révoquée dans Resend, pas seulement retirée.
6. Dans le service `api` de `/home/tmz/allonzy/serveur/compose.yaml` (hors dépôt, à reporter dans `aide-memoire-serveur.md`) :
   ```yaml
   EMAIL_TRANSPORT: resend
   EMAIL_EXPEDITEUR: "Allonzy <bonjour@allonzy.app>"
   RESEND_API_KEY: ${API_RESEND_API_KEY:?API_RESEND_API_KEY manquant dans .env}
   ```
   puis `docker compose up -d api`. Tant que ce n'est pas fait, le serveur de développement reste en `capture`.

## Vérifier
- Local : `EMAIL_DOSSIER_CAPTURE=.emails` dans `apps/api/.env`, déclencher l'envoi, lire le fichier dans `apps/api/.emails/`.
- Resend : onglet « Emails » du tableau de bord (statut de chaque envoi) ; en-têtes reçus `spf=pass` et `dkim=pass`.
