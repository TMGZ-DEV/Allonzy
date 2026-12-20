import { CENTRES_INTERET, type CentreInteret } from '@allonzy/shared';
import { useState } from 'react';

import { ErreurClientApi } from '../api';
import { Bouton, Carte, Puces, Texte } from '../composants';
import { useModifierCentresInteret } from '../donnees';

const OPTIONS = CENTRES_INTERET.map(({ cle, libelle }) => ({ valeur: cle, libelle }));

interface Props {
  /** Centres choisis, tels que rendus par l'API. */
  centresInteret: readonly CentreInteret[];
}

/**
 * Centres d'intérêts sur « Mon profil » (T01.3) : les centres choisis, puis la liste complète
 * à cocher ou décocher, enregistrée d'un coup (la sélection remplace la précédente).
 */
export function CentresInteret({ centresInteret }: Props) {
  const [selection, setSelection] = useState<CentreInteret[] | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const { mutateAsync: enregistrer, isPending } = useModifierCentresInteret();

  function basculer(cle: CentreInteret) {
    setSelection((avant) =>
      avant?.includes(cle) ? avant.filter((c) => c !== cle) : [...(avant ?? []), cle],
    );
  }

  async function valider(choisis: CentreInteret[]) {
    setErreur(null);
    try {
      await enregistrer({ centresInteret: choisis });
      setSelection(null);
    } catch (err) {
      setErreur(
        err instanceof ErreurClientApi ? err.message : 'Une erreur est survenue. Réessaie.',
      );
    }
  }

  return (
    <Carte>
      <Texte variante="corpsFort">Centres d’intérêts</Texte>
      {selection ? (
        <>
          <Texte couleur="texteSecondaire">Choisis-en autant que tu veux.</Texte>
          <Puces options={OPTIONS} selection={selection} onBasculer={basculer} />
          {erreur ? (
            <Texte couleur="erreur" accessibilityRole="alert">
              {erreur}
            </Texte>
          ) : null}
          <Bouton
            libelle="Enregistrer"
            chargement={isPending}
            onPress={() => {
              void valider(selection);
            }}
          />
          <Bouton
            libelle="Annuler"
            variante="contour"
            onPress={() => {
              setErreur(null);
              setSelection(null);
            }}
          />
        </>
      ) : (
        <>
          {centresInteret.length > 0 ? (
            <Puces
              options={OPTIONS.filter(({ valeur }) => centresInteret.includes(valeur))}
              selection={centresInteret}
            />
          ) : (
            <Texte couleur="texteSecondaire">Aucun centre d’intérêt choisi.</Texte>
          )}
          <Bouton
            libelle={
              centresInteret.length > 0
                ? 'Modifier mes centres d’intérêts'
                : 'Choisir mes centres d’intérêts'
            }
            variante="contour"
            onPress={() => {
              setSelection([...centresInteret]);
            }}
          />
        </>
      )}
    </Carte>
  );
}
