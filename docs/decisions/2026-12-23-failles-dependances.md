# Failles des dépendances

**Problème** : `npm audit --omit=dev` signalait 1 faille critique et 18 hautes, toutes dans des dépendances indirectes.

**Choix retenu**

- Expo 58.1.5 et React Native 0.88.2, versions recommandées par Expo ; Vite 8.4.5 déclaré à la racine (outil de test).
- Versions forcées dans `overrides` tant que Prisma, `simple-plist` et `react-native-svg` ne les prennent pas d'eux-mêmes : `mysql2`, `plist`, `css-select`.
- `react-native` y est aussi fixé, sinon npm installe une seconde copie plus récente : à changer en même temps que `apps/mobile/package.json`.

**Reste** : des failles modérées (`minimatch`, `glob`) et `parse5` (haute), seulement dans les outils de construction et de test. Les corriger imposerait des versions majeures que ces outils n'acceptent pas encore.
