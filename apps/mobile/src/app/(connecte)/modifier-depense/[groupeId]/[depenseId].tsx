import { useLocalSearchParams } from 'expo-router';

import { Ecran } from '../../../../composants';
import { FormulaireDepense } from '../../../../depenses/FormulaireDepense';
import { EtatRequete, useDepense, useModifierDepense } from '../../../../donnees';

/**
 * Modification d'une dépense (T04.5), ouverte depuis son détail : le formulaire de création,
 * prérempli. L'API refuse qui n'est ni l'auteur ni l'administrateur.
 */
export default function ModifierDepense() {
  const { groupeId, depenseId } = useLocalSearchParams<{ groupeId: string; depenseId: string }>();
  const depense = useDepense(groupeId, depenseId);
  const { mutateAsync: modifierDepense } = useModifierDepense(groupeId, depenseId);
  // Le formulaire s'ouvre une fois la dépense lue : ses champs partent de ses valeurs.
  return depense.data ? (
    <FormulaireDepense
      groupeId={groupeId}
      titreEcran="Modifier la dépense"
      libelleBouton="Enregistrer les modifications"
      initiale={depense.data}
      envoyer={modifierDepense}
    />
  ) : (
    <Ecran>
      <EtatRequete requete={depense}>{() => null}</EtatRequete>
    </Ecran>
  );
}
