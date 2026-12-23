# Une carte aux couleurs d'Allonzy (US17, #204)

**Problème** : la carte standard d'OpenStreetMap, trop chargée, jurait avec la direction artistique.

**Choix retenus** (essai choisi et plan validé par Tomicho) :

- **Style maison** `apps/mobile/src/carte/styleCarte.ts`, fait des couleurs du thème : papier, routes blanches, grands axes jaunes, parcs menthe, eau bleu ciel. Noms en français quand ils existent, sans arrêts de bus.
- **MapLibre** (`@maplibre/maplibre-react-native`) : un style de couleurs demande des données vectorielles, que des images ne permettent pas. Apporte le zoom à deux doigts. Ses autorisations de localisation, inutiles ici, sont bloquées dans `app.json`.
- **OpenFreeMap** pour les données : gratuit, sans compte, usage commercial permis, sans garantie de service. Google Maps écarté : compte avec facturation.
- Politique de confidentialité en version 11 : OpenFreeMap voit l'adresse IP du téléphone, à la place d'OpenStreetMap.

**Limites** : nouvel APK nécessaire ; pas de carte sur iPhone dans Expo Go, un message la remplace. Fournisseur à confirmer pour la production (T16.1).
