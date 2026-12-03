# Journal du pilote automatique

Expérience lancée le 3 décembre 2026 : les agents traitent seuls le backlog d'Allonzy, du choix du ticket à la fusion dans `develop` (skill `.claude/skills/pilote-auto`). Une ligne par session, écrite par l'agent. Les décisions prises seul sont dans `docs/decisions/` (mention « Décidé par l'agent »).

| Date | Ticket | Résultat | Durée | Skills | Relecture | Décisions seul | Difficultés |
|---|---|---|---|---|---|---|---|
| 2026-12-03 | #79 Squelette de l'API | fusionné (#96) | — | — | branche déjà prête, reprise par le chef de projet | — | code écrit avant le pilote auto |
| 2026-12-03 | #75 Identité visuelle | fusionné | ~25 min | redaction, design | 1 mineur (logotype en `<text>` non vectorisé), 0 critique | [identité visuelle](decisions/2026-12-03-identite-visuelle.md) : piste unique au lieu de 2-3 pistes validées par Tomicho | sous-agent `relecteur` introuvable (session lancée depuis le dossier parent) : relu par un agent général avec ses consignes ; logotype non rendu visuellement (pas d’outil de rendu SVG sur le serveur) |
