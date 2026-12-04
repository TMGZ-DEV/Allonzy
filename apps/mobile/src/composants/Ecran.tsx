import { StatusBar } from 'expo-status-bar';
import { RefreshControl, ScrollView } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { ReactNode } from 'react';

import { useTheme } from '../theme';

export interface EcranProps {
  children: ReactNode;
  /** Tirer-pour-rafraîchir (voir `useTirerPourRafraichir`) ; absent, l'écran ne le propose pas. */
  rafraichir?: { rafraichissement: boolean; rafraichir: () => void };
}

/** Fond et marges d'un écran défilant ; la barre d'état suit le thème clair ou sombre. */
export function Ecran({ children, rafraichir }: EcranProps) {
  const theme = useTheme();
  const zones = useSafeAreaInsets();
  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: theme.couleurs.fond }}
      refreshControl={
        rafraichir ? (
          <RefreshControl
            refreshing={rafraichir.rafraichissement}
            onRefresh={rafraichir.rafraichir}
            tintColor={theme.couleurs.primaire}
            colors={[theme.couleurs.primaire]}
            progressViewOffset={zones.top}
          />
        ) : undefined
      }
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
