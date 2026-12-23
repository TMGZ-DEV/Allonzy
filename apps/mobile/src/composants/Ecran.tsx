import { StatusBar } from 'expo-status-bar';
import type { ReactNode } from 'react';
import { Platform, RefreshControl, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { theme } from '../theme';
import { EviterClavier } from './EviterClavier';

/** Haut du contenu : 56 pt comme sur la maquette, davantage si l'encoche le demande. */
export function useHautEcran(): number {
  const { top } = useSafeAreaInsets();
  return Math.max(theme.tailles.hautEcran, top + theme.espacements.e8);
}

export interface EcranProps {
  children: ReactNode;
  /** Tirer-pour-rafraîchir (voir `useTirerPourRafraichir`) ; absent, l'écran ne le propose pas. */
  rafraichir?: { rafraichissement: boolean; rafraichir: () => void };
  /** Écart entre les blocs de la page. */
  ecart?: keyof typeof theme.espacements;
  /** Marge du bas ; davantage si le téléphone le demande. */
  bas?: 'e20' | 'e24';
  /** Bandeau pleine largeur collé au bord haut, sous l'encoche (carte). */
  bandeau?: ReactNode;
  /** Écran au-dessus de la barre d'onglets, qui porte déjà la marge du bas. */
  onglet?: boolean;
  /** Commande fixe au bas de l'écran, toujours visible sous le contenu qui défile. */
  pied?: ReactNode;
}

/**
 * Fond et marges d'un écran défilant. Le contenu remplit au moins la hauteur : un bloc en
 * `marginTop: 'auto'` se cale donc en bas, comme sur la maquette.
 */
export function Ecran({
  children,
  rafraichir,
  ecart = 'e12',
  bas = 'e24',
  bandeau,
  onglet = false,
  pied,
}: EcranProps) {
  const zones = useSafeAreaInsets();
  const haut = useHautEcran();
  const margeBas = Math.max(theme.espacements[bas], zones.bottom);
  return (
    // iPhone : la page défile d'elle-même au-dessus du clavier (`automaticallyAdjustKeyboardInsets`).
    <EviterClavier actif={Platform.OS === 'android'}>
      <ScrollView
        style={{ flex: 1, backgroundColor: theme.couleurs.fond }}
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets
        refreshControl={
          rafraichir ? (
            <RefreshControl
              refreshing={rafraichir.rafraichissement}
              onRefresh={rafraichir.rafraichir}
              tintColor={theme.couleurs.encre}
              colors={[theme.couleurs.encre]}
              progressViewOffset={zones.top}
            />
          ) : undefined
        }
        contentContainerStyle={{
          flexGrow: 1,
          paddingHorizontal: theme.tailles.margeEcran,
          paddingTop: bandeau ? 0 : haut,
          paddingBottom: onglet ? 0 : pied ? theme.espacements.e12 : margeBas,
          gap: theme.espacements[ecart],
        }}
      >
        {bandeau ? (
          <View style={{ marginHorizontal: -theme.tailles.margeEcran }}>{bandeau}</View>
        ) : null}
        {children}
        <StatusBar style="dark" />
      </ScrollView>
      {pied ? (
        <View
          style={{
            paddingHorizontal: theme.tailles.margeEcran,
            paddingTop: theme.espacements.e8,
            paddingBottom: margeBas,
          }}
        >
          {pied}
        </View>
      ) : null}
    </EviterClavier>
  );
}
