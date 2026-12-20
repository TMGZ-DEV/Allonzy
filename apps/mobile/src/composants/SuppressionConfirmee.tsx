import { useState } from 'react';

import { ErreurClientApi } from '../api';
import { Bouton } from './Bouton';
import { Texte } from './Texte';

/**
 * Bouton de suppression demandant confirmation dans la carte, affiché seulement si le lecteur en a
 * le droit ; un échec (droit perdu…) est affiché sous la carte, tant qu'elle reste à l'écran.
 */
export function SuppressionConfirmee({
  autorisee,
  libelle,
  question,
  consequence,
  confirmer,
  chargement,
  supprimer,
}: {
  autorisee: boolean;
  libelle: string;
  question: string;
  consequence: string;
  confirmer: string;
  chargement: boolean;
  supprimer: () => Promise<void>;
}) {
  const [confirmation, setConfirmation] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);

  async function valider() {
    setErreur(null);
    try {
      await supprimer();
    } catch (err) {
      setConfirmation(false);
      setErreur(
        err instanceof ErreurClientApi ? err.message : 'Une erreur est survenue. Réessaie.',
      );
    }
  }

  return (
    <>
      {autorisee ? (
        confirmation ? (
          <>
            <Texte variante="corpsFort">{question}</Texte>
            <Texte couleur="texteSecondaire">{consequence}</Texte>
            <Bouton
              libelle={confirmer}
              chargement={chargement}
              onPress={() => {
                void valider();
              }}
            />
            <Bouton
              libelle="Annuler"
              variante="contour"
              onPress={() => {
                setConfirmation(false);
              }}
            />
          </>
        ) : (
          <Bouton
            libelle={libelle}
            variante="contour"
            onPress={() => {
              setConfirmation(true);
            }}
          />
        )
      ) : null}
      {erreur ? (
        <Texte couleur="erreur" accessibilityRole="alert">
          {erreur}
        </Texte>
      ) : null}
    </>
  );
}
