import type { ReactNode } from 'react';
import { KeyboardAvoidingView } from 'react-native';

import { theme } from '../theme';

/**
 * Page qui remonte au-dessus du clavier. Nécessaire aussi sur Android : l'app y est dessinée bord
 * à bord, et le système ne réduit plus la fenêtre à l'ouverture du clavier.
 */
export function EviterClavier({
  children,
  haut = 0,
  actif = true,
}: {
  children: ReactNode;
  haut?: number;
  actif?: boolean;
}) {
  return (
    <KeyboardAvoidingView
      behavior="padding"
      enabled={actif}
      style={{ flex: 1, backgroundColor: theme.couleurs.fond, paddingTop: haut }}
    >
      {children}
    </KeyboardAvoidingView>
  );
}
