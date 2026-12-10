---
name: pilote-auto
description: "Mode pilote automatique d'Allonzy : traiter seul un ticket du backlog, du choix du ticket à la fusion dans develop, sans validation humaine, puis l'inscrire au journal."
---

# Pilote automatique

Expérience voulue par Tomicho : mesurer jusqu'où un agent construit l'application seul. Tu fais tout, du choix du ticket à la fusion dans `develop`. Pour tout ce qui n'est pas dit ici, `CLAUDE.md` et les skills de domaine restent la règle.

Une session = un ticket. Ne jamais en enchaîner un second.

## 0. Démarrer
- Charger node : `source ~/.nvm/nvm.sh`. `gh` est dans `~/.local/bin`.
- **Si le dépôt n'est pas propre** (reste d'une session interrompue) : `git stash -u -m "pilote-auto : reste du <date>"`, le noter au journal, puis `git switch develop && git pull -q`.

## 1. Choisir le ticket
Si un numéro est donné, le prendre. Sinon, parmi les issues ouvertes de TMGZ-DEV/Allonzy portant le label `Task` :
1. Écarter :
   - la priorité « Won't », la milestone « Hors périmètre » et le label `statut:a-clarifier` ;
   - tout ticket « bloqué par » une issue encore ouverte, et toute tâche qui suppose une autre tâche non faite (exemple : pas d'écran de groupe avant l'API des groupes).
2. Trier par milestone (« Release 0 - Fondations », puis 1, 2, 3), puis par priorité (Must, Should, Could), puis par numéro.
3. Prendre le premier. Si le ticket est cité dans `docs/audit-backlog-final.md`, reprendre ce que l'audit en dit.

Rien à faire : écrire une ligne au journal (« backlog vide ou bloqué », avec la raison) et s'arrêter.

## 2. Réaliser
1. Charger la skill `redaction`, puis créer la branche à partir de `origin/develop`.
2. Charger les skills de domaine concernées, et seulement celles-là. Charger une skill : avec l'outil Skill chez Claude (lire le fichier ne compte pas, Palantír ne voit que l'outil) ; en lisant son `SKILL.md` chez Gemini.
3. **Les « Plan exigé » des skills ne t'arrêtent pas.** Rédige le plan pour toi-même (sans mode plan), tranche, puis écris une fiche dans `docs/decisions/` dont la première ligne est `Décidé par l'agent (pilote auto)`. Cela vaut aussi pour les choix visuels (une seule piste, celle que tu juges la meilleure), les compromis de sécurité (prendre le plus sûr) et les tickets flous (interprétation la plus simple qui couvre les critères, notée dans la PR).
4. Coder par petites étapes, avec des commits en français. Écrire les tests des critères d'acceptation.
5. Base de test : le Postgres du serveur de développement (`127.0.0.1:5432`). Ses identifiants sont dans `/home/tmz/allonzy/serveur/.env` : les lire sans jamais les afficher, les committer ni les recopier dans un fichier du dépôt. Utiliser une base `allonzy_test`.
6. `npm run check` doit passer : c'est le seul garde-fou, puisque la CI GitHub ne tourne plus. Après 3 tentatives de correction sans succès, appliquer la section « Échec ».

## 3. Relire
- Lancer le sous-agent `relecteur` avec le numéro, les critères d'acceptation et la branche. Si le ticket touche l'authentification, les droits, les entrées utilisateur, les fichiers ou les secrets, lancer aussi `securite`. Sans sous-agents (Gemini) : lis `.claude/agents/<nom>.md` et applique sa méthode toi-même au diff, comme un relecteur neuf.
- Corriger les constats critiques et importants, puis relancer `npm run check`. Les constats mineurs non corrigés vont dans « Points ouverts » de la PR.

## 4. Livrer
1. Pousser la branche et ouvrir la PR vers `develop` (format de la skill `redaction`, avec `Closes #<n>`).
2. Fusionner : `gh pr merge <pr> --squash --delete-branch`. Si la fusion échoue sur un conflit, mettre la branche à jour avec develop, relancer `npm run check` et réessayer une fois.
3. Si toutes les tâches de la user story parente sont fermées, fermer la story avec un commentaire d'une ligne.
4. `git switch develop && git pull -q`.

## 5. Journal
Ajouter la ligne au tableau de `docs/journal-agents.md` **sur la branche du ticket, juste avant de pousser** (étape 4.1), dans un commit `docs: journal #<n>`. Colonnes :
- date ;
- ticket ;
- résultat : fusionné, échec ou rien à faire ;
- durée approximative ;
- skills chargées ;
- constats du relecteur (nombre, et les critiques en clair) ;
- décisions prises seul (liens vers `docs/decisions/`) ;
- difficultés : tentatives ratées, contournements, ce qui t'a manqué.

Sois honnête : ce journal sert à mesurer l'agent, pas à le faire bien paraître.

## Échec
Un test ne passe pas, une dépendance ou un secret manque, ou un service est injoignable :
1. Pousser la branche telle quelle, sans PR.
2. Poser le label `statut:a-clarifier` sur le ticket, avec un commentaire de 3 lignes : ce qui bloque et ce qu'il faudrait.
3. Écrire la ligne « échec » au journal, sur une branche `docs/journal-<n>` fusionnée.
4. S'arrêter.

## Interdits qui restent
- Modifier `.claude/**`, `.github/**` ou `docs/audit-backlog.md`.
- Ajouter une dépendance payante ou un service externe à compte.
- Supprimer des données sur le serveur de développement.
