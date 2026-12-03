# Allonzy

Application mobile d'organisation de voyages en groupe : profils, groupes, dépenses partagées, calendrier commun et messagerie.

- Stack : React Native + Expo + TypeScript (mobile), Node.js + Express + Socket.IO (API), PostgreSQL + Prisma, stockage photos S3 sur Garage.
- Arborescence (monorepo, workspaces npm) : `apps/api/`, `apps/mobile/`, `packages/shared/`.
- Backlog : issues GitHub (US en épics, tâches en sous-issues, milestones Release 1/2/3 et « Hors périmètre »). Audit : `docs/audit-backlog-final.md`.
- Serveur de développement : `docs/infra/serveur-de-developpement.md`.
- Langue : français pour le code commenté, les commits, les PR et la documentation.

## Git

- `develop` est la branche par défaut et la cible de toutes les PR. `main` ne reçoit que les versions finales, fusionnées par Tomicho.
- Branches : `{type}/{numero}-{sujet}` : type parmi feat, fix, docs, chore ; sujet de 2 à 4 mots en minuscules, sans accents, séparés par des tirets, qui disent ce que fait le ticket (ex. `feat/12-creation-groupe`, `fix/31-solde-negatif`). 40 caractères au plus, jamais d'identifiant aléatoire ni de préfixe d'outil (`claude/…`). Les PR contiennent `Closes #<n>`.
- Aucune ligne de co-signature dans les commits.

## Definition of Done

Un ticket est « terminé côté agent » quand :
- `npm install` (ou `npm ci`) puis `npm run check` (format:check, lint, typecheck, test) passent sur la branche ;
- chaque critère d'acceptation est couvert, et la PR dit comment le tester ;
- des tests sont ajoutés ou mis à jour pour le code modifié ;
- aucun chemin protégé (`.claude/agent.config.yml`) n'est modifié sans que le ticket le demande ;
- la PR vise `develop` et contient `Closes #<n>` ; la ligne du ticket est ajoutée à `docs/journal-agents.md`.

En pilote automatique, l'agent fusionne lui-même dans `develop` ; il n'y a plus de CI GitHub (seulement `npm run check` en local). Tomicho supervise depuis Palantír et fusionne seul dans `main`.

## Fonctionnement

**Mode actuel : pilote automatique.** Un agent par session traite un ticket, du choix à la fusion, sans validation humaine, avec la skill `.claude/skills/pilote-auto/SKILL.md`. Les sessions sont lancées par la boucle de Palantír (« traite le ticket suivant » ou « traite le ticket #n »). L'ancien mode supervisé (skill `agent-unique-github`) reste possible si Tomicho le demande. Configuration : `.claude/agent.config.yml`.
- Skills de domaine dans `.claude/skills/`, à charger seulement quand le ticket touche leur domaine : `backend` (apps/api, packages/shared), `frontend` (apps/mobile), `design` (docs/design), `infra` (serveur de développement, docs/infra), `securite` (liste de vérification), `redaction` (branche, commits, PR).
- Sous-agents en lecture seule dans `.claude/agents/` : `relecteur` (regard neuf sur le diff, à chaque ticket) et `securite` (si le ticket touche son périmètre). Ils ne modifient jamais rien.
- Ordre des tickets d'un lot : story parente avant ses tâches ; milestone la plus ancienne d'abord ; priorité Must, Should, puis Could, jamais « Won't » ni « Hors périmètre » ; dépendances « bloqué par » respectées. Un ticket avec le label `statut:a-clarifier` est sauté. Si le ticket est cité dans `docs/audit-backlog-final.md`, reprendre ce que l'audit en dit.
- Ordre dans un ticket qui touche plusieurs domaines : design, puis back, puis front, sur une seule branche.
- Décisions (plans exigés par une skill, compromis de sécurité, choix visuels) : en pilote automatique, l'agent tranche et écrit une fiche « Décidé par l'agent » dans `docs/decisions/`.
- Interdits : pousser directement sur `develop` (toujours par une PR), toucher à `main`, afficher ou écrire un secret, modifier à la main les labels `step:in_wait` et `step:in_verif` (miroirs du board, posés par le workflow « Synchroniser les labels avec le board »).
- Une session neuve et courte par récapitulatif et par ticket : ne jamais enchaîner plusieurs lots dans une même session.
