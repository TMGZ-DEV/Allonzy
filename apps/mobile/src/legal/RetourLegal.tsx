import { useRouter } from 'expo-router';

import { Lien } from '../composants';

/** « Retour » d'un écran légal ouvert hors des piles : l'écran précédent, sinon l'accueil. */
export function RetourLegal() {
  const router = useRouter();
  return (
    <Lien
      libelle="Retour"
      onPress={() => {
        if (router.canGoBack()) router.back();
        else router.replace('/');
      }}
    />
  );
}
