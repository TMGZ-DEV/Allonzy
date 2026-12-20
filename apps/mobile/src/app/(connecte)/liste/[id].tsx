import {
  type ElementListe as ElementDeListe,
  LIBELLE_ELEMENT_MAX,
  schemaAjoutElement,
} from '@allonzy/shared';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable } from 'react-native';

import { ErreurClientApi } from '../../../api';
import { Bouton, ChampSaisie, ElementListe, Ecran, EtatVide, Texte } from '../../../composants';
import {
  EtatRequete,
  useAjouterElement,
  useListeCommune,
  useRetirerElement,
  useTirerPourRafraichir,
} from '../../../donnees';
import { useSalonGroupe } from '../../../temps-reel';

/**
 * Liste commune du groupe (T06.3) : la même pour tous ses membres, ouverte depuis l'onglet Plus.
 * Champ d'ajout en tête (T06.1), « Retirer » sur chaque élément (T06.2) ; les changements des
 * autres membres arrivent par le temps réel.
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
              <Elements groupeId={id} elements={elements} />
            )}
          </>
        )}
      </EtatRequete>
    </Ecran>
  );
}

/**
 * Éléments de la liste, chacun avec son action « Retirer », sans confirmation : un élément se
 * rajoute en un geste. L'appui sur la ligne reste libre pour cocher (T06.5).
 */
function Elements({ groupeId, elements }: { groupeId: string; elements: ElementDeListe[] }) {
  const retrait = useRetirerElement(groupeId);
  const [erreur, setErreur] = useState<string>();

  async function retirer(elementId: string) {
    setErreur(undefined);
    try {
      await retrait.mutateAsync(elementId);
    } catch (err) {
      setErreur(
        err instanceof ErreurClientApi ? err.message : 'Une erreur est survenue. Réessaie.',
      );
    }
  }

  return (
    <>
      {erreur ? (
        <Texte variante="legende" couleur="erreur">
          {erreur}
        </Texte>
      ) : null}
      {elements.map((e) => {
        // Un retrait à la fois : `variables` ne garde que le dernier élément visé.
        const enCours = retrait.isPending;
        return (
          <ElementListe
            key={e.id}
            titre={e.libelle}
            droite={
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Retirer ${e.libelle}`}
                accessibilityState={{ disabled: enCours }}
                disabled={enCours}
                hitSlop={12}
                onPress={() => {
                  void retirer(e.id);
                }}
              >
                <Texte variante="corpsFort" couleur={enCours ? 'texteSecondaire' : 'erreur'}>
                  Retirer
                </Texte>
              </Pressable>
            }
          />
        );
      })}
    </>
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
