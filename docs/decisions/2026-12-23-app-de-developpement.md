Décidé par Tomicho

# App de développement sur Android plutôt qu'Expo Go

**Problème** : Expo Go ne prend pas nos modules natifs (notifications push, retour de Google) et dépend de la version des magasins.

**Choix retenu**

- `expo-dev-client` : un APK de développement construit sur le serveur, qui charge le code depuis Metro, comme pour Clario. Aucun compte Expo nécessaire.
- iPhone : Expo Go reste utilisé (`expo start --go`), faute de Mac et de compte Apple Developer.

**Raison** : une vraie app installée, plus proche de la version finale. Contrepartie : un nouvel APK à chaque changement natif.
