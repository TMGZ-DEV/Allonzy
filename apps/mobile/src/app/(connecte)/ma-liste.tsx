import { useRouter } from 'expo-router';

import { Bouton, Ecran, EtatVide, Texte } from '../../composants';
import {
  EtatRequete,
  useAjouterElementPersonnel,
  useCocherElementPersonnel,
  useListePersonnelle,
  useRetirerElementPersonnel,
  useTirerPourRafraichir,
} from '../../donnees';
import { ChampAjoutElement, ElementsEditables } from '../../listes/ListeEditable';

/**
 * Liste personnelle (T06.4) : la même depuis l'onglet Plus de chaque groupe et depuis le profil,
 * visible par l'utilisateur seul. Mêmes gestes que la liste commune : ajouter, cocher, retirer.
 */
export default function EcranListePersonnelle() {
  const router = useRouter();
  const liste = useListePersonnelle();
  const ajout = useAjouterElementPersonnel();
  const retrait = useRetirerElementPersonnel();
  const coche = useCocherElementPersonnel();
  const rafraichir = useTirerPourRafraichir(liste.refetch);
  return (
    <Ecran rafraichir={rafraichir}>
      <Bouton
        libelle="‹ Retour"
        variante="contour"
        onPress={() => {
          router.back();
        }}
      />
      <Texte variante="titreEcran">Ma liste personnelle</Texte>
      <EtatRequete requete={liste}>
        {({ elements }) => (
          <>
            <ChampAjoutElement ajout={ajout} />
            {elements.length === 0 ? (
              <EtatVide
                titre="Liste vide"
                message="Tes affaires à préparer, pour tous tes voyages. Toi seul vois cette liste."
              />
            ) : (
              <ElementsEditables elements={elements} retrait={retrait} coche={coche} />
            )}
          </>
        )}
      </EtatRequete>
    </Ecran>
  );
}
