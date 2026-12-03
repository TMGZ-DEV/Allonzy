import { useRouter } from 'expo-router';

import { Bouton, Ecran, Texte } from '../../composants';
import { useSession } from '../../session/session';

/** Écran vide d'inscription : le formulaire viendra avec T13.3. */
export default function Inscription() {
  const { connecter } = useSession();
  const router = useRouter();

  return (
    <Ecran>
      <Texte variante="titreEcran">Inscription</Texte>
      <Bouton libelle="Créer mon compte" onPress={connecter} />
      <Bouton
        libelle="J'ai déjà un compte"
        variante="contour"
        onPress={() => {
          router.dismissTo('/connexion');
        }}
      />
    </Ecran>
  );
}
