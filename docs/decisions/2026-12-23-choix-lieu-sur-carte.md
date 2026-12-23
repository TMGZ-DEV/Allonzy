# Choisir un lieu sur une carte et l'ouvrir dans Google Maps ou Waze (US21, #213)

**Problème** : le lieu d'une proposition ou d'une activité n'était qu'un texte, parfois mal localisé et impossible à ouvrir dans une application de navigation.

**Choix retenus** (plan validé par Tomicho) :

- **Point choisi dans Allonzy**, sur la carte OpenStreetMap existante : Google Maps ne renvoie pas de point à une autre application, et sa carte intégrée demande un compte avec facturation.
- **`latitude` et `longitude` facultatives** sur les deux tables (migration). Le point passe avant le géocodage du texte ; modifier le texte le retire. Un point sans lieu est refusé.
- **Deux lectures** réservées aux membres, 60 par quart d'heure et par compte, recherches gardées en mémoire : `GET /groupes/:id/lieux?recherche=` et `GET /groupes/:id/lieux/adresse?latitude=&longitude=`. Pas de suggestion à chaque lettre : Nominatim l'interdit.
- **Liens universels** vers Google Maps et Waze, sans dépendance : application si elle est installée, navigateur sinon. Sans point, le texte et le pays sont cherchés.
- Politique de confidentialité en version 9 : recherches et points touchés envoyés à OpenStreetMap.

**Limite** : la recherche reste dans le pays du groupe. Fournisseur dédié à choisir pour la production (T16.1).
