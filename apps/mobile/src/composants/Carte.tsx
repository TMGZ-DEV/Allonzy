import { View } from 'react-native';
import type { ViewProps } from 'react-native';

import { useTheme } from '../theme';

/** Carte plate : surface, bordure fine décorative, rayon moyen, sans ombre. */
export function Carte({ style, ...reste }: ViewProps) {
  const theme = useTheme();
  return (
    <View
      style={[
        {
          backgroundColor: theme.couleurs.surface,
          borderColor: theme.couleurs.bordure,
          borderWidth: theme.tailles.traitFin,
          borderRadius: theme.rayons.moyen,
          padding: theme.espacements.l,
          gap: theme.espacements.s,
        },
        style,
      ]}
      {...reste}
    />
  );
}
