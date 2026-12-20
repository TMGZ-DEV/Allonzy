Décidé par l'agent (pilote auto)

# Meilleurs créneaux de disponibilité (T09.3, #48)

**Problème.** Le ticket demande des créneaux « classés par nombre de membres disponibles, puis par durée », sans dire ce qu'est un créneau quand les membres changent d'un jour à l'autre, ni comment le montrer dans un calendrier qui n'existe pas encore pour les disponibilités.

**Choix retenus.**

- Un créneau est maximal : des jours consécutifs où les mêmes membres sont tous disponibles, prolongés tant qu'ils le restent. Les créneaux plus courts que la durée minimale sont écartés ; seuls les 10 mieux classés sont renvoyés (égalité : le plus tôt d'abord).
- Calcul pur dans `packages/shared` (testable sans base, linéaire en débuts de plage × membres), servi par `GET /groupes/:id/disponibilites/creneaux?dureeMin=n` (1 à 60 jours, 2 par défaut), recalculé à chaque lecture : pas de table ni de migration.
- Les jours passés sont ignorés (« aujourd'hui » en UTC, raccourci assumé).
- Écran : section « Meilleurs créneaux » dans l'écran Disponibilités, durée choisie parmi 1, 2, 3, 5, 7 jours ; la mise en évidence « dans le calendrier » devient la mise en avant du premier créneau (bordure épaisse, mention « Meilleur créneau »).

**Raison.** Interprétation la plus simple qui couvre les critères, sans changer le schéma ni la navigation.
