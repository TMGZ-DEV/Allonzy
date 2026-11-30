---
name: redaction
description: "À charger pour nommer et créer une branche, écrire un message de commit, une description de PR, un commentaire GitHub ou une fiche de docs/decisions/ d'Allonzy."
---

## Branche
- Format `{type}/{numero}-{sujet}` : type parmi feat, fix, docs, chore ; sujet de 2 à 4 mots en minuscules, sans accents, séparés par des tirets, qui dit ce que fait le ticket (pas le titre recopié). 40 caractères au plus, jamais d'identifiant aléatoire ni de préfixe d'outil (`claude/…`).
- Exemples : « Créer un groupe de voyage » (#12) → `feat/12-creation-groupe` ; « Le solde affiche un montant négatif » (#31) → `fix/31-solde-negatif`.
- Création : `git status --porcelain` doit être vide (sinon s'arrêter), puis `git fetch origin develop && git switch -c <nom> origin/develop`.

## Commits
- En français, à l'impératif ou au présent, préfixe du type (`feat:`, `fix:`, `docs:`, `chore:`).
- Jamais de ligne de co-signature (`Co-Authored-By`).

## Description de PR
Vers `develop`. Le titre dit ce qui change, sans préfixe de commit. Corps, le plus court possible :

```
<Ce qui est nouveau, en 1 à 3 phrases.>
Comment tester : <étapes courtes, Expo Go ou API sur le serveur de développement>
Vérifications : npm run check sans erreur (ou l'écart constaté). Relectures : relecteur, securite si lancé.
Points ouverts : <constats non corrigés, une ligne chacun ; seulement s'il y en a>
Closes #<numéro>
```

## Autres textes
- Commentaire GitHub : 3 lignes au plus.
- Fiche de décision : `docs/decisions/AAAA-MM-JJ-sujet-en-clair.md`, 15 lignes au plus (problème, choix retenu, raison).
- README.md, CLAUDE.md, docs/ : modifier la phrase concernée plutôt qu'ajouter un paragraphe ; jamais d'historique ni de récit.
- Ne jamais modifier `docs/audit-backlog.md` (trace historique).
