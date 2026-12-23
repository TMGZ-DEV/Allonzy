import { useLocalSearchParams, useRouter } from 'expo-router';

import { Ecran, EnTetePage, EtatVide, Retour } from '../../../composants';
import {
  EtatRequete,
  useAjouterElement,
  useCocherElement,
  useGroupe,
  useListeCommune,
  useRetirerElement,
  useTirerPourRafraichir,
} from '../../../donnees';
import { ChampAjoutElement, ElementsEditables } from '../../../listes/ListeEditable';
import { useSalonGroupe } from '../../../temps-reel';

/**
 * Liste commune du groupe (T06.3) : la même pour tous ses membres, ouverte depuis l'onglet Plus.
 * Champ d'ajout en tête (T06.1), « Retirer » sur chaque élément (T06.2), appui sur la ligne pour
 * cocher (T06.5) ; les changements des autres membres arrivent par le temps réel.
 */
export default function EcranListeCommune() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const liste = useListeCommune(id);
  const ajout = useAjouterElement(id);
  const retrait = useRetirerElement(id);
  const coche = useCocherElement(id);
  const rafraichir = useTirerPourRafraichir(liste.refetch);
  const groupe = useGroupe(id);
  useSalonGroupe(id);
  return (
    <Ecran rafraichir={rafraichir}>
      <Retour
        libelle="Plus"
        onPress={() => {
          router.back();
        }}
      />
      <EnTetePage surtitre={groupe?.nom ?? ''} titre="Liste commune" />
      <EtatRequete requete={liste}>
        {({ elements }) => (
          <>
            <ChampAjoutElement ajout={ajout} />
            {elements.length === 0 ? (
              <EtatVide
                titre="Liste vide"
                message="Courses, affaires à emporter, choses à faire : cette liste est partagée avec tout le groupe."
              />
            ) : (
              <ElementsEditables
                elements={elements}
                retrait={retrait}
                coche={coche}
                sousTitre={(e) =>
                  e.fait ? `Coché par ${e.faitPar?.pseudo ?? 'un ancien membre'}` : undefined
                }
              />
            )}
          </>
        )}
      </EtatRequete>
    </Ecran>
  );
}
