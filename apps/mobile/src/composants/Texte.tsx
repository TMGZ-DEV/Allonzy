import { Text } from 'react-native';
import type { TextProps, TextStyle } from 'react-native';

import { theme } from '../theme';
import type { NomCouleur, VarianteTexte } from '../theme';

export interface TexteProps extends TextProps {
  variante?: VarianteTexte;
  couleur?: NomCouleur;
}

/** Texte de l'application : style typographique et couleur pris dans le thème. */
export function Texte({ variante = 'corps', couleur = 'encre', style, ...reste }: TexteProps) {
  const typo: TextStyle = theme.typographie[variante];
  const enTitre = typo.fontFamily === theme.typographie.titrePage.fontFamily;
  return (
    <Text
      maxFontSizeMultiplier={enTitre ? theme.echelleTitreMax : theme.echelleTexteMax}
      style={[typo, { color: theme.couleurs[couleur] }, style]}
      {...reste}
    />
  );
}
