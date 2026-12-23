import { View } from 'react-native';

import { theme } from '../theme';
import { Icone } from './Icone';

/** Case de 22 pt, noire et cochée ou vide ; la ligne qui la porte gère l'appui et l'annonce. */
export function CaseACocher({ cochee }: { cochee: boolean }) {
  return (
    <View
      style={{
        width: theme.tailles.caseACocher,
        height: theme.tailles.caseACocher,
        borderRadius: theme.rayons.coin,
        borderWidth: theme.tailles.contour,
        borderColor: theme.couleurs.encre,
        backgroundColor: theme.couleurs[cochee ? 'encre' : 'blanc'],
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      {cochee ? <Icone nom="coche" couleur="blanc" taille="moyenne" trait={3} /> : null}
    </View>
  );
}
