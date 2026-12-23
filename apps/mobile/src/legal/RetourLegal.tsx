import { useRouter } from 'expo-router';

import { Retour } from '../composants';

/** « Retour » d'un écran légal ouvert hors des piles : l'écran précédent, sinon l'accueil. */
export function RetourLegal() {
  const router = useRouter();
  return (
    <Retour
      libelle="Retour"
      onPress={() => {
        if (router.canGoBack()) router.back();
        else router.replace('/');
      }}
    />
  );
}
