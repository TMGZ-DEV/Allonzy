import { StatusBar } from 'expo-status-bar';
import { ScrollView } from 'react-native';
import type { ReactNode } from 'react';

import { useTheme } from '../theme';

export interface EcranProps {
  children: ReactNode;
}

/** Fond et marges d'un écran défilant ; la barre d'état suit le thème clair ou sombre. */
export function Ecran({ children }: EcranProps) {
  const theme = useTheme();
  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: theme.couleurs.fond }}
      contentContainerStyle={{
        padding: theme.tailles.margeEcran,
        // shortcut: marge haute fixe en attendant les zones sûres de la navigation (T12.4).
        paddingTop: theme.espacements.xxl * 2,
        gap: theme.espacements.l,
      }}
    >
      {children}
      <StatusBar style={theme.sombre ? 'light' : 'dark'} />
    </ScrollView>
  );
}
