import { useLocalSearchParams } from 'expo-router';

import { useCreerProposition } from '../../../donnees';
import { FormulaireProposition } from '../../../propositions/FormulaireProposition';

/** Nouvelle proposition d'activité du groupe ; revient à l'onglet Agenda, où elle apparaît. */
export default function NouvelleProposition() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { mutateAsync: creerProposition } = useCreerProposition(id);
  return <FormulaireProposition groupeId={id} envoyer={creerProposition} />;
}
