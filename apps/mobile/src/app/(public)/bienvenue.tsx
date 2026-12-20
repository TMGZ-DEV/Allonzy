import { NOM_APPLICATION, decrireApplication } from '@allonzy/shared';
import { useRouter } from 'expo-router';

import configuration from '../../../app.json';
import { Ecran, Lien, Texte } from '../../composants';
import { ConnexionApple } from '../../session/ConnexionApple';
import { ConnexionGoogle } from '../../session/ConnexionGoogle';

const description = decrireApplication({
  nom: NOM_APPLICATION,
  version: configuration.expo.version,
});

/**
 * Premier écran sans session : Apple (iOS) et Google en premier, l'e-mail en lien secondaire
 * (maquette : docs/design/maquettes/bienvenue.svg).
 */
export default function Bienvenue() {
  const router = useRouter();

  return (
    <Ecran>
      <Texte variante="titreEcran">{NOM_APPLICATION}</Texte>
      <Texte couleur="texteSecondaire">Organise tes voyages entre amis, au même endroit.</Texte>
      <ConnexionApple />
      <ConnexionGoogle />
      <Lien
        libelle="Continuer avec un e-mail"
        onPress={() => {
          router.push('/connexion');
        }}
      />
      <Texte variante="legende" couleur="texteSecondaire">
        {description}
      </Texte>
      <Lien
        libelle="Politique de confidentialité"
        onPress={() => {
          router.push('/confidentialite');
        }}
      />
      <Lien
        libelle="Conditions d’utilisation"
        onPress={() => {
          router.push('/conditions');
        }}
      />
    </Ecran>
  );
}
