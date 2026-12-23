import { View } from 'react-native';
import type { ViewProps } from 'react-native';

import { theme } from '../theme';
import type { NomCouleur } from '../theme';

export interface CarteProps extends ViewProps {
  couleur?: NomCouleur;
}

/** Carte d'une couleur pleine, très arrondie, sans contour ni ombre. */
export function Carte({ couleur = 'sable', style, ...reste }: CarteProps) {
  return (
    <View
      style={[
        {
          backgroundColor: theme.couleurs[couleur],
          borderRadius: theme.rayons.carte,
          padding: theme.espacements.e14,
          gap: theme.espacements.e10,
        },
        style,
      ]}
      {...reste}
    />
  );
}
