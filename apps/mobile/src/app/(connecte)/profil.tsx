import { useRouter } from 'expo-router';

import { Bouton, Ecran, Texte } from '../../composants';
import { useSession } from '../../session/session';

/** Écran « Mon profil », vide jusqu'à T01.6 ; il porte déjà la déconnexion. */
export default function Profil() {
  const { deconnecter } = useSession();
  const router = useRouter();

  return (
    <Ecran>
      <Texte variante="titreEcran">Mon profil</Texte>
      <Bouton
        libelle="Se déconnecter"
        variante="contour"
        onPress={() => {
          void deconnecter();
        }}
      />
      {__DEV__ ? (
        <Bouton
          libelle="Catalogue des composants"
          variante="contour"
          onPress={() => {
            router.push('/demo');
          }}
        />
      ) : null}
    </Ecran>
  );
}
