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
  useCocherElement,
  useListeCommune,
  useRetirerElement,
  useTirerPourRafraichir,
} from '../../../donnees';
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
 * Éléments de la liste, déjà dans l'ordre de l'API (cochés en bas). Appui sur la ligne : coche ou
 * décoche (T06.5), avec le pseudo de qui l'a coché. « Retirer », sans confirmation : un élément
 * se rajoute en un geste.
 */
function Elements({ groupeId, elements }: { groupeId: string; elements: ElementDeListe[] }) {
  const retrait = useRetirerElement(groupeId);
  const coche = useCocherElement(groupeId);
  const [erreur, setErreur] = useState<string>();

  async function agir(action: () => Promise<unknown>) {
    setErreur(undefined);
    try {
      await action();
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
        // Une action à la fois (retrait ou coche) : pas de coche d'un élément en cours de retrait.
        const enCours = retrait.isPending || coche.isPending;
        return (
          <ElementListe
            key={e.id}
            titre={e.libelle}
            sousTitre={e.fait ? `Coché par ${e.faitPar?.pseudo ?? 'un ancien membre'}` : undefined}
            coche={e.fait}
            // shortcut: coche en texte, comme le choix des participants d'une dépense, en
            // attendant les icônes Lucide.
            gauche={<Texte variante="corpsFort">{e.fait ? '✓' : '○'}</Texte>}
            onPress={() => {
              if (enCours) return;
              void agir(() => coche.mutateAsync({ elementId: e.id, fait: !e.fait }));
            }}
            droite={
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Retirer ${e.libelle}`}
                accessibilityState={{ disabled: enCours }}
                disabled={enCours}
                hitSlop={12}
                onPress={() => {
                  void agir(() => retrait.mutateAsync(e.id));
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
