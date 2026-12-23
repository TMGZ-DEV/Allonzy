import type { ReactNode } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { theme } from '../theme';
import { Texte } from './Texte';

export interface FeuilleProps {
  visible: boolean;
  onFermer: () => void;
  /** Une action est en cours : la feuille ne se ferme pas d'un toucher à côté. */
  bloquee?: boolean;
  titre: string;
  children: ReactNode;
}

/** Feuille qui monte du bas de l'écran, sur un voile sombre ; toucher le voile la ferme. */
export function Feuille({ visible, onFermer, bloquee = false, titre, children }: FeuilleProps) {
  const { bottom } = useSafeAreaInsets();
  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      statusBarTranslucent
      navigationBarTranslucent
      onRequestClose={bloquee ? undefined : onFermer}
    >
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={{ flex: 1, justifyContent: 'flex-end', backgroundColor: theme.couleurs.voile }}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Fermer"
          disabled={bloquee}
          onPress={onFermer}
          style={{ flex: 1 }}
        />
        <View
          accessibilityViewIsModal
          style={{
            backgroundColor: theme.couleurs.fond,
            borderTopLeftRadius: theme.rayons.feuille,
            borderTopRightRadius: theme.rayons.feuille,
            paddingTop: theme.rayons.onglet,
            paddingHorizontal: theme.tailles.margeEcran,
            paddingBottom: Math.max(theme.espacements.e28, bottom),
            gap: theme.espacements.e10,
          }}
        >
          <Texte variante="titreCarte" accessibilityRole="header">
            {titre}
          </Texte>
          {children}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

/** Deux boutons côte à côte, au bas d'une feuille. */
export function BoutonsFeuille({ children }: { children: ReactNode }) {
  return (
    <View
      style={{
        flexDirection: 'row',
        gap: theme.espacements.e10,
        marginTop: theme.espacements.e6,
      }}
    >
      {children}
    </View>
  );
}
