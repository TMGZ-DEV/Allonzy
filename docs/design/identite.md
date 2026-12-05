# Identité visuelle d'Allonzy

Piste unique retenue par l'agent en pilote automatique (voir `docs/decisions/2026-12-03-identite-visuelle.md`) : **« Ciel et sentier »**, un bleu de ciel profond pour la confiance (dépenses, soldes) et un orange d'aventure pour les actions de groupe.

Sources (plugin `ui-ux-pro-max`) : style « Flat Design » (recommandé pour une application mobile de voyage et de partage de dépenses) ; palette « Travel/Tourism Agency » (bleu ciel et orange aventure), assombrie pour atteindre le contraste AA avec du texte blanc ; paire de polices « Nunito + DM Sans » (titres arrondis, texte géométrique lisible).

## Style
- Plat : pas de dégradé ni d'ombre portée marquée ; une seule élévation légère pour les feuilles et menus.
- Icônes : Lucide (traits de 2 pt, coins arrondis), jamais d'emoji comme icône.
- Animations de 150 à 200 ms, désactivées si l'utilisateur réduit les animations.

## Palette

Les noms de jetons sont ceux du futur thème (`apps/mobile`, T12.3). « Sur X » est la couleur du texte posé sur X.

| Jeton | Clair | Sombre | Usage |
|---|---|---|---|
| `primaire` | `#0369A1` | `#38BDF8` | boutons principaux, liens, onglet actif |
| `surPrimaire` | `#FFFFFF` | `#082F49` | texte sur `primaire` |
| `secondaire` | `#C2410C` | `#FB923C` | action de groupe mise en avant (ajouter une dépense, une activité) |
| `surSecondaire` | `#FFFFFF` | `#0B1220` | texte sur `secondaire` |
| `succes` | `#15803D` | `#4ADE80` | solde positif, confirmation |
| `erreur` | `#B91C1C` | `#F87171` | solde négatif, erreur, suppression |
| `alerte` | `#B45309` | `#FBBF24` | avertissement |
| `surEtat` | `#FFFFFF` | `#0B1220` | texte sur `succes`, `erreur`, `alerte` |
| `fond` | `#F8FAFC` | `#0B1220` | fond des écrans |
| `surface` | `#FFFFFF` | `#152033` | cartes, feuilles, champs |
| `surfaceAlt` | `#EEF2F7` | `#1E2A40` | zones secondaires, bulles de messages reçus |
| `texte` | `#0F172A` | `#E2E8F0` | texte principal |
| `texteSecondaire` | `#475569` | `#94A3B8` | légendes, dates, aides |
| `bordure` | `#E2E8F0` | `#243049` | séparateurs décoratifs |
| `bordureChamp` | `#64748B` | `#7C8BA1` | contour des champs et cases (3:1 minimum) |

### Contrastes vérifiés (WCAG 2.1)
Calculés avec la formule de luminance relative du WCAG.

| Paire | Clair | Sombre |
|---|---|---|
| `surPrimaire` sur `primaire` | 5,93 | 6,48 |
| `surSecondaire` sur `secondaire` | 5,18 | 8,27 |
| `surEtat` sur `succes` / `erreur` / `alerte` | 5,02 / 6,47 / 5,02 | 10,74 / 6,77 / 11,22 |
| `texte` sur `fond` / `surface` | 17,06 / 17,85 | 15,19 / 13,24 |
| `texteSecondaire` sur `fond` / `surface` | 7,24 / 7,58 | 7,30 / 6,37 |
| `texte` / `texteSecondaire` sur `surfaceAlt` | — / 6,74 | 11,66 / 5,61 |
| `primaire` (lien) sur `fond` / `surface` | 5,67 / 5,93 | 8,74 / 7,62 |
| `erreur` (texte) sur `fond` / `surface` | 6,18 / 6,47 | 6,77 / 5,90 |
| `succes` (texte) sur `fond` / `surface` | 4,79 / 5,02 | 10,74 / 9,37 |
| `alerte` (texte) sur `fond` / `surface` | 4,80 / 5,02 | 11,22 / 9,78 |
| `bordureChamp` sur `surface` | 4,76 | 4,71 |

Tout texte atteint 4,5:1 (AA). `bordure` est décorative et n'a pas besoin de 3:1 ; tout contour qui signale une commande utilise `bordureChamp`. Un montant n'est jamais signalé par la couleur seule : signe `+` ou `−` toujours affiché.

## Typographie
Polices Google Fonts sous licence OFL, chargées avec `@expo-google-fonts/nunito` et `@expo-google-fonts/dm-sans`. Exception : le bouton « Continuer avec Google » suit la charte de Google (Roboto Medium 14, logo « G », fond `#FFFFFF` / bordure `#747775` / texte `#1F1F1F` en clair, `#131314` / `#8E918F` / `#E3E3E3` en sombre) ; celui d'Apple est le bouton natif.

| Style | Police | Taille / interligne (pt) | Graisse |
|---|---|---|---|
| `titreEcran` | Nunito | 28 / 34 | 800 |
| `titreSection` | Nunito | 22 / 28 | 700 |
| `titreCarte` | Nunito | 18 / 24 | 700 |
| `corps` | DM Sans | 16 / 24 | 400 |
| `corpsFort` | DM Sans | 16 / 24 | 500 |
| `montant` | DM Sans, chiffres tabulaires | 16 / 24 | 500 |
| `legende` | DM Sans | 13 / 18 | 400 |
| `bouton` | DM Sans | 16 / 20 | 500 |

Le texte suit la taille de police choisie par l'utilisateur (pas de `allowFontScaling={false}`), avec une limite à 1,5 fois.

## Espacements, rayons, tailles
- Espacements (pt) : `xs` 4, `s` 8, `m` 12, `l` 16, `xl` 24, `xxl` 32. Marge latérale des écrans : 16.
- Rayons (pt) : `petit` 8 (champs, puces), `moyen` 12 (boutons, cartes), `grand` 20 (feuilles du bas), `rond` 999 (avatars, pastilles).
- Zone tactile minimale : 44 × 44 pt. Hauteur des boutons et des champs : 48.

## Logotype
`logotype.svg` : le mot « allonzy » en Nunito 800, couleur `primaire`, suivi d'une épingle de lieu orange (`secondaire`) qui tient lieu de point final. Icône d'application : `icone.svg`, l'épingle blanche sur carré arrondi `primaire`. Proposition provisoire : le nom affiché et le logo définitifs restent le choix de Tomicho et du groupe.

## Mode sombre
Oui, dès la première version : la palette sombre ci-dessus est définie maintenant, et le thème (T12.3) suit le réglage du téléphone (`useColorScheme`) sans réglage dans l'application. Un choix manuel clair / sombre / système pourra venir plus tard dans le profil.
