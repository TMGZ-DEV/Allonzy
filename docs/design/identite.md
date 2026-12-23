# Identité visuelle d'Allonzy

Carnet de voyage : fond papier, grands titres en capitales, cartes de couleurs franches, tampons, polaroïds et mots manuscrits. Style défini par Tomicho avec Claude Design (décision : `docs/decisions/2026-12-23-direction-artistique.md`). Les écrans maquettés sont copiés à l'identique ; les autres ne réemploient que les éléments ci-dessous.

Les valeurs vivent dans `apps/mobile/src/theme/jetons.ts`, seul fichier qui contient une couleur ou une taille en chiffres. L'application est toujours claire, quel que soit le réglage du téléphone.

## Palette

| Jeton | Valeur | Usage |
|---|---|---|
| `fond` | `#F6F3EC` | fond des écrans |
| `blanc` | `#FFFFFF` | champs, bulles reçues, fiche de la carte |
| `encre` | `#141414` | texte, bouton principal, barre d'onglets, « Toi » |
| `texteSecondaire` | `#5E5A52` | légendes, dates, aides |
| `texteAttenue` | `#3D3A34` | texte courant discret |
| `texteSurCouleur` | `#2B2B2B` | texte secondaire sur une carte de couleur |
| `corail` | `#FF6B4A` | prochain voyage, onglet courant, lieu choisi |
| `jaune` | `#FFD84D` | argent : solde, coût total, dépense |
| `lilas` | `#C9BBFF` | messages, sondages, voyage à venir |
| `menthe` | `#A6E3C0` | comptes soldés, propositions, tuiles |
| `rose` | `#F9A8D4` | propositions, tuiles |
| `bleu` | `#1D4ED8` | activités, mes messages, liens, mots manuscrits |
| `sable` | `#EDE6D6` | voyages terminés, galerie de l'accueil |
| `pierre` | `#E9E4D8` | boutons neutres, segments, retour |
| `trait` / `traitSable` | `#E4DFD3` / `#DDD6C6` | séparateurs décoratifs |
| `succes` / `erreur` | `#166534` / `#B91C1C` | solde positif / solde négatif, erreur, suppression |
| `ciel`, `peche`, `route` | `#BFE0F5`, `#FFC9A8`, `#8A8578` | dessins, interrupteur éteint |

Avatars : jaune, lilas, menthe, rose dans l'ordre des membres ; l'utilisateur connecté est « Toi », blanc sur encre.

### Contrastes vérifiés (WCAG 2.1)

| Texte | Fonds (rapport) |
|---|---|
| `encre` | fond 16,62 · blanc 18,42 · corail 6,54 · jaune 13,32 · lilas 10,56 · menthe 12,61 · rose 10,16 · sable 14,82 · pierre 14,52 |
| `blanc` | encre 18,42 · bleu 6,70 · erreur 6,47 |
| `jaune` | encre 13,32 |
| `texteSecondaire` | fond 6,19 · blanc 6,86 · sable 5,52 |
| `texteAttenue` | fond 10,23 · sable 9,11 |
| `texteSurCouleur` | jaune 10,24 · lilas 8,11 · rose 7,81 · menthe 9,69 |
| `bleu` | fond 6,05 · jaune 4,84 |
| `erreur` | fond 5,84 · pierre 5,10 |
| `succes` | fond 6,43 |

Tout texte atteint 4,5:1 (AA). Un montant n'est jamais signalé par la couleur seule : le signe `+` ou `−` est toujours écrit.

## Typographie
Google Fonts sous licence OFL, chargées avec `@expo-google-fonts`.

| Police | Emploi | Tailles (pt) |
|---|---|---|
| League Gothic, capitales | titres, montants mis en avant | 120 (Bienvenue), 88 (montant), 84 (accueil), 64 (page), 48 à 22 (cartes, sections) |
| DM Sans 400, 500, 700 | tout le reste | 20 (accroche), 16 et 15 (corps), 14 (boutons), 13 (détail), 12 (mentions, étiquettes) |
| Caveat | mots et légendes manuscrits, jamais une information | 30, 24, 22, 18, 17 |

Le texte suit la taille choisie sur le téléphone jusqu'à 1,5 fois ; les titres en League Gothic, déjà très grands, jusqu'à 1,15 fois.

Exception : le vrai bouton « Continuer avec Google » suivra la charte de Google (Roboto Medium 14, logo « G »), celui d'Apple sera le bouton natif. Tant que ces connexions ne sont pas ouvertes, les boutons de la maquette tiennent leur place.

## Formes
- Espacements : 2, 3, 4, 6, 8, 10, 12, 14, 16, 20, 24, 28. Marge latérale des écrans : `margeEcran`.
- Rayons : 14 (boutons, champs), 16 (bulles), 18 (tuiles), 20 (fiches), 24 (cartes), 28 (feuilles, barre d'onglets), 32 (affiche), rond (avatars).
- Zone tactile minimale : 44 × 44.
- Pas de dégradé ; une ombre légère seulement sous les polaroïds et la fiche de la carte.
- Tampon (12°), polaroïds et mots manuscrits (−6° à 5°) sont penchés, le reste est droit.
- Icônes : traits arrondis de `composants/Icone.tsx`, jamais d'emoji.
- Photo en grand : photo entière sur fond `encre`, auteur, jour et heure dessous ; la même depuis la galerie et la messagerie.
- Ajouts à la maquette (#211) : poubelle ronde blanche en haut à droite d'une proposition, bouton rond fléché à droite du tri de la galerie.
- Dessins de la maquette (tram, mer, azulejo, montagnes) : à la place des photos tant que la galerie est vide.

## Logotype et icône
`logotype.svg` et `icone.svg` datent de l'ancienne identité et restent provisoires : le nom et le logo définitifs sont à choisir par Tomicho et le groupe.
