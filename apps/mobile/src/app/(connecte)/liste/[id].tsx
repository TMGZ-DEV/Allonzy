import { LIBELLE_ELEMENT_MAX, schemaAjoutElement } from '@allonzy/shared';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';

import { ErreurClientApi } from '../../../api';
import { Bouton, ChampSaisie, ElementListe, Ecran, EtatVide, Texte } from '../../../composants';
import {
  EtatRequete,
  useAjouterElement,
  useListeCommune,
  useTirerPourRafraichir,
} from '../../../donnees';
import { useSalonGroupe } from '../../../temps-reel';

/**
 * Liste commune du groupe (T06.3) : la même pour tous ses membres, ouverte depuis l'onglet Plus.
 * Champ d'ajout en tête (T06.1) ; les ajouts des autres membres arrivent par le temps réel.
 */
export default function EcranListeCommune() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const liste = useListeCommune(id);
  const rafraichir = useTirerPourRafraichir(liste.refetch);
  useSalonGroupe(id);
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
        {({ elements }) => (
          <>
            <ChampAjout groupeId={id} />
            {elements.length === 0 ? (
              <EtatVide
                titre="Liste vide"
                message="Courses, affaires à emporter, choses à faire : cette liste est partagée avec tout le groupe."
              />
            ) : (
              elements.map((e) => <ElementListe key={e.id} titre={e.libelle} />)
            )}
          </>
        )}
      </EtatRequete>
    </Ecran>
  );
}

/** Champ d'ajout d'un élément : libellé obligatoire, vidé une fois l'élément enregistré. */
function ChampAjout({ groupeId }: { groupeId: string }) {
  const ajout = useAjouterElement(groupeId);
  const [libelle, setLibelle] = useState('');
  const [erreur, setErreur] = useState<string>();

  async function ajouter() {
    if (ajout.isPending) return;
    const resultat = schemaAjoutElement.safeParse({ libelle });
    if (!resultat.success) {
      setErreur(resultat.error.issues[0]?.message);
      return;
    }
    setErreur(undefined);
    try {
      await ajout.mutateAsync(resultat.data);
      setLibelle('');
    } catch (err) {
      setErreur(
        err instanceof ErreurClientApi ? err.message : 'Une erreur est survenue. Réessaie.',
      );
    }
  }

  return (
    <>
      <ChampSaisie
        libelle="Nouvel élément"
        value={libelle}
        onChangeText={setLibelle}
        placeholder="Crème solaire, pain, réserver le taxi…"
        erreur={erreur}
        maxLength={LIBELLE_ELEMENT_MAX}
        returnKeyType="done"
        submitBehavior="submit"
        onSubmitEditing={() => {
          void ajouter();
        }}
      />
      <Bouton
        libelle="Ajouter"
        chargement={ajout.isPending}
        onPress={() => {
          void ajouter();
        }}
      />
    </>
  );
}
