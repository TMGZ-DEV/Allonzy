Proposé par l'agent (pilote auto), à valider par Tomicho : rien n'est encore souscrit ni déployé

# Hébergement de la production (#132)

**Problème** : il faut une API de production séparée du serveur de dev (base, photos, secrets), en région UE, joignable en HTTPS depuis Internet, avec une sauvegarde chiffrée hors machine.

**Proposition** (prix indicatifs, à vérifier au moment de souscrire) :
- **Serveur** : un petit VPS en UE (Hetzner Cloud CX22 à Falkenstein, environ 5 €/mois, ou Scaleway / OVH en France pour un coût voisin), avec la même pile Docker Compose que le dev : API, PostgreSQL, Garage.
- **HTTPS** : un domaine à acheter (environ 10 €/an), Caddy en frontal pour les certificats Let's Encrypt automatiques. Seuls les ports 80 et 443 sont ouverts ; SSH passe par Tailscale, sans port public.
- **Sauvegarde** : `pg_dump` et photos chiffrés avec `restic` chaque nuit vers un stockage S3 hors du serveur (Hetzner Storage Box ou Backblaze B2, quelques €/mois).
- **Déploiement** : `docker compose pull && docker compose up -d`, migrations au démarrage comme en dev (#86).
- **Supervision** : sonde Uptime Kuma du serveur de dev sur `https://<domaine>/api/v1/health`.

**Raison** : coût total d'environ 10 €/mois, données en UE, et une pile déjà éprouvée en dev, donc rien de nouveau à apprendre.

**Pourquoi l'agent s'arrête là** : souscrire un hébergeur, un domaine ou un stockage demande un compte payant, ce que le pilote automatique n'a pas le droit de faire. Le ticket demande aussi ta validation.
