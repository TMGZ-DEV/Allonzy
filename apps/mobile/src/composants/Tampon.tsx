import { View } from 'react-native';
import type { ViewStyle } from 'react-native';

import { theme } from '../theme';
import type { NomCouleur } from '../theme';
import { Texte } from './Texte';

export interface TamponProps {
  /** Deux lignes courtes, ex. « LISBOA / 04 · 27 ». */
  lignes: [string, string];
  couleur?: NomCouleur;
  grand?: boolean;
  /** Place du tampon dans sa carte. */
  style?: ViewStyle;
}

/** Tampon de passeport : cercle en pointillé, penché. Décoratif, absent du lecteur d'écran. */
export function Tampon({ lignes, couleur = 'encre', grand = false, style }: TamponProps) {
  const cote = grand ? theme.tailles.tamponGrand : theme.tailles.tampon;
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[
        {
          width: cote,
          height: cote,
          borderWidth: theme.tailles.traitEpais,
          borderStyle: 'dashed',
          borderColor: theme.couleurs[couleur],
          borderRadius: theme.rayons.rond,
          alignItems: 'center',
          justifyContent: 'center',
          transform: [{ rotate: theme.rotations.tampon }],
        },
        style,
      ]}
    >
      <Texte
        variante="tampon"
        couleur={couleur}
        maxFontSizeMultiplier={1}
        style={{ textAlign: 'center' }}
      >
        {lignes.join('\n')}
      </Texte>
    </View>
  );
}
