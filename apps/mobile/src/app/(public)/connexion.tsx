import { NOM_APPLICATION, decrireApplication } from '@allonzy/shared';
import { useRouter } from 'expo-router';

import configuration from '../../../app.json';
import { Bouton, Ecran, Texte } from '../../composants';
import { useSession } from '../../session/session';

const description = decrireApplication({
  nom: NOM_APPLICATION,
  version: configuration.expo.version,
});

/** Écran vide de connexion : le formulaire viendra avec T13.3. */
export default function Connexion() {
  const { connecter } = useSession();
  const router = useRouter();

  return (
    <Ecran>
      <Texte variante="titreEcran">Connexion</Texte>
      <Bouton libelle="Se connecter" onPress={connecter} />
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
