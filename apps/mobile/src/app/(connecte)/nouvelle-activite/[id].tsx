import { useLocalSearchParams } from 'expo-router';

import { FormulaireActivite } from '../../../calendrier/FormulaireActivite';
import { Ecran } from '../../../composants';
import { EtatRequete, useCreerActivite, usePropositions } from '../../../donnees';

/**
 * Nouvelle activité du calendrier commun ; revient à l'onglet Agenda, où elle apparaît. Avec
 * `?proposition=<id>`, le formulaire reprend le titre, le lieu et la description de cette
 * proposition d'activité (déjà en cache depuis l'onglet Agenda).
 */
export default function NouvelleActivite() {
  const { id, proposition: propositionId } = useLocalSearchParams<{
    id: string;
    proposition?: string;
  }>();
  const { mutateAsync: creerActivite } = useCreerActivite(id);
  const propositions = usePropositions(id);
  if (propositionId && propositions.data === undefined) {
    return (
      <Ecran>
        <EtatRequete requete={propositions}>{() => null}</EtatRequete>
      </Ecran>
    );
  }
  const reprise = propositionId
    ? propositions.data?.propositions.find((p) => p.id === propositionId)
    : undefined;
  return <FormulaireActivite groupeId={id} envoyer={creerActivite} initiale={reprise} />;
}
