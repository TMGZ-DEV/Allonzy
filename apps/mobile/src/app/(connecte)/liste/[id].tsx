import { useLocalSearchParams, useRouter } from 'expo-router';

import { Bouton, Ecran, EtatVide, Texte } from '../../../composants';
import { EtatRequete, useListeCommune, useTirerPourRafraichir } from '../../../donnees';

/**
 * Liste commune du groupe (T06.3) : la même pour tous ses membres, ouverte depuis l'onglet Plus.
 * shortcut: vide tant que l'ajout d'éléments (T06.1, #28) n'existe pas.
 */
export default function EcranListeCommune() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const liste = useListeCommune(id);
  const rafraichir = useTirerPourRafraichir(liste.refetch);
  return (
    <Ecran rafraichir={rafraichir}>
      <Bouton
        libelle="‹ Plus"
        variante="contour"
        onPress={() => {
          router.back();
        }}
      />
      <Texte variante="titreEcran">Liste commune</Texte>
      <EtatRequete requete={liste}>
        {() => (
          <EtatVide
            titre="Liste vide"
            message="Courses, affaires à emporter, choses à faire : cette liste est partagée avec tout le groupe."
          />
        )}
      </EtatRequete>
    </Ecran>
  );
}
