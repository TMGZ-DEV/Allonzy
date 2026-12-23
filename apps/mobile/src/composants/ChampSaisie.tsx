import { useState } from 'react';
import { TextInput, View } from 'react-native';
import type { TextInputProps, ViewStyle } from 'react-native';

import { theme } from '../theme';
import type { NomCouleur } from '../theme';
import { Texte } from './Texte';

export interface ChampSaisieProps extends Omit<TextInputProps, 'style'> {
  libelle: string;
  /** Texte d'aide sous le champ, remplacé par le message d'erreur s'il y en a un. */
  aide?: string;
  erreur?: string;
  /** Champ mis en avant : grands chiffres sur fond jaune (montant d'une dépense). */
  montant?: boolean;
  /** Place du champ dans sa ligne. */
  style?: ViewStyle;
}

/** Champ de saisie avec libellé visible, aide et message d'erreur. */
export function ChampSaisie({
  libelle,
  aide,
  erreur,
  montant = false,
  multiline,
  onFocus,
  onBlur,
  style,
  ...reste
}: ChampSaisieProps) {
  const [actif, setActif] = useState(false);
  const message = erreur ?? aide;
  const contour: NomCouleur = erreur ? 'erreur' : actif ? 'bleu' : 'encre';

  return (
    <View style={[{ gap: theme.espacements.e6 }, style]}>
      <Texte variante="detailFort">{libelle}</Texte>
      <TextInput
        accessibilityLabel={libelle}
        accessibilityHint={message}
        placeholderTextColor={theme.couleurs.texteSecondaire}
        maxFontSizeMultiplier={montant ? theme.echelleTitreMax : theme.echelleTexteMax}
        multiline={multiline}
        onFocus={(e) => {
          setActif(true);
          onFocus?.(e);
        }}
        onBlur={(e) => {
          setActif(false);
          onBlur?.(e);
        }}
        style={{
          // Sans interligne : il décale le texte saisi vers le bas sur iPhone.
          fontFamily: (montant ? theme.typographie.enseigne : theme.typographie.saisie).fontFamily,
          fontSize: (montant ? theme.typographie.enseigne : theme.typographie.saisie).fontSize,
          minHeight: theme.tailles.boutonMoyen,
          paddingHorizontal: theme.espacements.e14,
          paddingVertical: multiline ? theme.espacements.e12 : 0,
          borderRadius: theme.rayons.bouton,
          borderWidth: theme.tailles.contour,
          borderColor: theme.couleurs[contour],
          backgroundColor: theme.couleurs[montant ? 'jaune' : 'blanc'],
          color: theme.couleurs.encre,
        }}
        {...reste}
      />
      {message ? (
        <Texte
          variante="detail"
          couleur={erreur ? 'erreur' : 'texteSecondaire'}
          accessibilityLiveRegion={erreur ? 'polite' : 'none'}
        >
          {message}
        </Texte>
      ) : null}
    </View>
  );
}
