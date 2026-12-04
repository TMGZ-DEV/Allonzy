import { NOM_APPLICATION, decrireApplication, schemaConnexion } from '@allonzy/shared';
import { useRouter } from 'expo-router';

import configuration from '../../../app.json';
import { Bouton, ChampSaisie, Ecran, Texte } from '../../composants';
import { ConnexionApple } from '../../session/ConnexionApple';
import { ConnexionGoogle } from '../../session/ConnexionGoogle';
import { useFormulaireIdentifiants } from '../../session/formulaire';
import { useSession } from '../../session/session';

const description = decrireApplication({
  nom: NOM_APPLICATION,
  version: configuration.expo.version,
});

export default function Connexion() {
  const { connecter } = useSession();
  const router = useRouter();
  const f = useFormulaireIdentifiants(schemaConnexion, connecter);

  return (
    <Ecran>
      <Texte variante="titreEcran">Connexion</Texte>
      <ChampSaisie
        libelle="E-mail"
        value={f.email}
        onChangeText={f.setEmail}
        erreur={f.erreurs.email}
        autoCapitalize="none"
        autoComplete="email"
        keyboardType="email-address"
        textContentType="emailAddress"
      />
      <ChampSaisie
        libelle="Mot de passe"
        value={f.motDePasse}
        onChangeText={f.setMotDePasse}
        erreur={f.erreurs.motDePasse ?? f.erreurs.general}
        secureTextEntry
        autoComplete="current-password"
        textContentType="password"
      />
      <Bouton
        libelle="Se connecter"
        chargement={f.envoi}
        onPress={() => {
          void f.valider();
        }}
      />
      <ConnexionApple />
      <ConnexionGoogle />
      <Texte variante="legende" couleur="texteSecondaire">
        Pas encore de compte ?
      </Texte>
      <Bouton
        libelle="Créer un compte"
        variante="contour"
        onPress={() => {
          router.push('/inscription');
        }}
      />
      <Texte variante="legende" couleur="texteSecondaire">
        {description}
      </Texte>
    </Ecran>
  );
}
