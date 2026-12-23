import { useState } from 'react';

import { ErreurClientApi } from '../api';
import { Bouton } from './Bouton';
import { BoutonsFeuille, Feuille } from './Feuille';
import { Texte } from './Texte';

export interface ConfirmationProps {
  visible: boolean;
  /** Ferme la feuille, sur « Annuler » comme après la réussite de l'action. */
  onFermer: () => void;
  question: string;
  consequence: string;
  /** Libellé de l'action, « Supprimer » par défaut. */
  confirmer?: string;
  /** Action sans perte (remboursement, transfert) : bouton à l'encre au lieu de rouge. */
  sansPerte?: boolean;
  /** Lance l'action ; une erreur levée s'affiche dans la feuille, qui reste ouverte. */
  action: () => Promise<unknown>;
}

/** Demande confirmation, dans une feuille, avant une action qui ne se défait pas. */
export function Confirmation({
  visible,
  onFermer,
  question,
  consequence,
  confirmer = 'Supprimer',
  sansPerte = false,
  action,
}: ConfirmationProps) {
  const [enCours, setEnCours] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);

  function fermer() {
    setErreur(null);
    onFermer();
  }

  async function valider() {
    setErreur(null);
    setEnCours(true);
    try {
      await action();
      fermer();
    } catch (err) {
      setErreur(
        err instanceof ErreurClientApi ? err.message : 'Une erreur est survenue. Réessaie.',
      );
    } finally {
      setEnCours(false);
    }
  }

  return (
    <Feuille visible={visible} onFermer={fermer} bloquee={enCours} titre={question}>
      <Texte couleur="texteAttenue">{consequence}</Texte>
      {erreur ? (
        <Texte couleur="erreur" accessibilityRole="alert">
          {erreur}
        </Texte>
      ) : null}
      <BoutonsFeuille>
        <Bouton
          libelle="Annuler"
          variante="neutre"
          desactive={enCours}
          onPress={fermer}
          style={{ flex: 1 }}
        />
        <Bouton
          libelle={confirmer}
          variante={sansPerte ? 'primaire' : 'dangerPlein'}
          chargement={enCours}
          onPress={() => {
            void valider();
          }}
          style={{ flex: 1 }}
        />
      </BoutonsFeuille>
    </Feuille>
  );
}
