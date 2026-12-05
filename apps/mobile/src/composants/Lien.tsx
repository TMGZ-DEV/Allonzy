import { Pressable } from 'react-native';

import { useTheme } from '../theme';
import { Texte } from './Texte';

export interface LienProps {
  libelle: string;
  onPress: () => void;
}

/** Action secondaire en texte (couleur primaire), zone tactile de 44 pt au moins. */
export function Lien({ libelle, onPress }: LienProps) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={libelle}
      onPress={onPress}
      style={({ pressed }) => ({
        minHeight: theme.tailles.zoneTactile,
        alignItems: 'center',
        justifyContent: 'center',
        opacity: pressed ? theme.opacites.appui : 1,
      })}
    >
      <Texte variante="bouton" couleur="primaire">
        {libelle}
      </Texte>
    </Pressable>
  );
}
