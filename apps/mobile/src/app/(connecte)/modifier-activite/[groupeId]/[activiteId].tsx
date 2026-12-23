import { useLocalSearchParams } from 'expo-router';

import { FormulaireActivite } from '../../../../calendrier/FormulaireActivite';
import { EtatVide, Ecran } from '../../../../composants';
import { EtatRequete, useActivites, useModifierActivite } from '../../../../donnees';

/**
 * Modification d'une activité du calendrier (T08.3), ouverte depuis l'onglet Agenda : le
 * formulaire de création, prérempli. L'API refuse qui n'est ni l'auteur ni l'administrateur.
 */
export default function ModifierActivite() {
  const { groupeId, activiteId } = useLocalSearchParams<{
    groupeId: string;
    activiteId: string;
  }>();
  // shortcut: l'activité est lue dans la liste du calendrier (déjà en cache depuis l'Agenda).
  const activites = useActivites(groupeId);
  const { mutateAsync: modifierActivite } = useModifierActivite(groupeId, activiteId);
  if (!activites.data) {
    return (
      <Ecran>
        <EtatRequete requete={activites}>{() => null}</EtatRequete>
      </Ecran>
    );
  }
  const activite = activites.data.activites.find((a) => a.id === activiteId);
  if (!activite) {
    return (
      <Ecran>
        <EtatVide titre="Activité introuvable" message="Cette activité n’est plus au calendrier." />
      </Ecran>
    );
  }
  return (
    <FormulaireActivite
      groupeId={groupeId}
      titreEcran="Modifier l’activité"
      libelleBouton="Enregistrer les modifications"
      initiale={activite}
      envoyer={modifierActivite}
    />
  );
}
