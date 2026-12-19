import { useLocalSearchParams } from 'expo-router';

import { FormulaireDepense } from '../../../depenses/FormulaireDepense';
import { useCreerDepense } from '../../../donnees';

/** Nouvelle dépense du groupe ; revient à l'onglet Dépenses, où elle apparaît. */
export default function NouvelleDepense() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { mutateAsync: creerDepense } = useCreerDepense(id);
  return (
    <FormulaireDepense
      groupeId={id}
      titreEcran="Nouvelle dépense"
      libelleBouton="Enregistrer la dépense"
      envoyer={creerDepense}
    />
  );
}
