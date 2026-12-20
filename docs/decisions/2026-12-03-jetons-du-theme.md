Décidé par l'agent (pilote auto)

# Jetons du thème et composants de base (T12.3, #77)

**Problème.** La skill frontend exige un plan pour les jetons du thème ; il fallait les traduire de `docs/design/identite.md` sans validation humaine.

**Choix retenu.**

- `apps/mobile/src/theme/jetons.ts` reprend à l'identique palette claire et sombre, espacements, rayons, tailles et typographie de l'identité ; c'est le seul fichier qui contient des valeurs chiffrées. `useTheme()` suit `useColorScheme` (pas de fournisseur de contexte : rien à régler dans l'application pour l'instant) ; `app.json` passe en `userInterfaceStyle: automatic`.
- Polices : `expo-font` et `@expo-google-fonts/{nunito,dm-sans}` (OFL, gratuites), importées graisse par graisse ; une famille par graisse plutôt que `fontWeight`, qui est peu fiable sur Android. En cas d'échec de chargement, l'application garde les polices du système.
- Valeurs absentes de l'identité, ajoutées au plus simple : avatar de 44 pt (zone tactile), traits de 1 et 2 pt, opacités 0,8 (appui) et 0,5 (désactivé).
- Composants : `Texte`, `Bouton`, `ChampSaisie`, `Carte`, `Avatar`, `ElementListe`, `EtatVide`, `Chargement`, `EtatErreur`, `Ecran`. Pas d'icône Lucide pour l'instant (évite `react-native-svg` tant qu'aucun écran n'en a besoin).
- Un test lit les sources hors `theme/` et refuse toute couleur ou taille littérale.

**Raison.** Couvrir les critères avec le moins de dépendances, et rendre la règle « aucune valeur en dur » vérifiable par `npm run check`.
