import { StatusBar } from 'expo-status-bar';
import { ScrollView } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { ReactNode } from 'react';

import { useTheme } from '../theme';

export interface EcranProps {
  children: ReactNode;
}

/** Fond et marges d'un écran défilant ; la barre d'état suit le thème clair ou sombre. */
export function Ecran({ children }: EcranProps) {
  const theme = useTheme();
  const zones = useSafeAreaInsets();
  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: theme.couleurs.fond }}
      contentContainerStyle={{
        padding: theme.tailles.margeEcran,
        // Marge de l'écran ajoutée aux zones sûres (encoche, barre d'état).
        paddingTop: zones.top + theme.tailles.margeEcran,
        gap: theme.espacements.l,
      }}
    >
      {children}
      <StatusBar style={theme.sombre ? 'light' : 'dark'} />
    </ScrollView>
  );
}
