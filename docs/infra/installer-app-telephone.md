# Installer Allonzy sur son téléphone (équipe)

L'app de développement tourne dans **Expo Go** et appelle l'API du serveur de développement via Tailscale ([décision](../decisions/2026-12-04-installation-telephones.md)).

## Une fois pour toutes
1. **Tailscale** : installer l'app Tailscale (Play Store ou App Store), puis accepter l'invitation au tailnet ou le partage de `allonzy-server` envoyé par Tomicho. Vérifier dans le navigateur du téléphone, Tailscale actif, que `https://allonzy-server.tail2cdbdb.ts.net:8445/api/v1/health` répond.
2. **Expo Go** : l'installer depuis le Play Store (Android) ou l'App Store (iPhone). Il doit prendre en charge le SDK 58 d'Expo (version de `expo` dans `apps/mobile/package.json`) ; les magasins ne proposent que la dernière version d'Expo Go, à vérifier avant chaque montée de SDK.
3. **Sur l'ordinateur** : cloner le dépôt, Node 22, puis `npm ci` à la racine.

## À chaque séance
1. Ordinateur et téléphone sur le même Wi-Fi ; Tailscale actif sur le téléphone (il ne sert qu'à l'API).
2. À la racine du dépôt : `npm run start -w @allonzy/mobile`.
3. Scanner le QR code : avec Expo Go sur Android, avec l'appareil photo sur iPhone.
4. (Facultatif) suivi des plantages : `ALLONZY_PLANTAGES_DSN` dans `apps/mobile/.env` ([suivi des plantages](suivi-plantages.md)).
5. L'app s'ouvre sur la connexion : créer un compte, il est enregistré dans la base `allonzy_api` du serveur de développement (jamais de données réelles).

Expo Go n'atteint pas l'ordinateur (Wi-Fi d'entreprise, partage de connexion, ou Tailscale qui gêne le réseau local sur iPhone) : lancer `npx expo start --tunnel` depuis `apps/mobile/`. Le tunnel ne transporte que le code de l'app ; il installe `@expo/ngrok` au premier usage. L'API passe toujours par Tailscale.

## Choisir l'API
L'adresse est fixée au lancement par `apps/mobile/app.config.ts` et lue par l'app dans `extra.urlApi` :

| Commande | API visée |
| --- | --- |
| `npm run start -w @allonzy/mobile` | serveur de développement (par défaut, `APP_ENV=dev`) |
| `APP_ENV=local npm run start -w @allonzy/mobile` | API locale `127.0.0.1:3000` (simulateur iOS ou navigateur) |
| `ALLONZY_API_URL=http://<ip-de-l-ordinateur>:3000/api/v1 npm run start -w @allonzy/mobile` | API locale depuis un vrai téléphone (`10.0.2.2` depuis l'émulateur Android) |

## En cas de souci
- « Erreur réseau » à la connexion : Tailscale coupé sur le téléphone, ou appareil absent du tailnet.
- « Project is incompatible with this version of Expo Go » : mettre Expo Go à jour, ou attendre la montée de SDK du projet.
