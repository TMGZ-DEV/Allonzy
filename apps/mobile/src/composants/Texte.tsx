import { Text } from 'react-native';
import type { TextProps } from 'react-native';

import { useTheme } from '../theme';
import type { NomCouleur, VarianteTexte } from '../theme';

export interface TexteProps extends TextProps {
  variante?: VarianteTexte;
  couleur?: NomCouleur;
}

/** Texte de l'application : style typographique et couleur pris dans le thème. */
export function Texte({ variante = 'corps', couleur = 'texte', style, ...reste }: TexteProps) {
  const theme = useTheme();
  return (
    <Text
      maxFontSizeMultiplier={theme.echelleTexteMax}
      style={[theme.typographie[variante], { color: theme.couleurs[couleur] }, style]}
      {...reste}
    />
  );
}
