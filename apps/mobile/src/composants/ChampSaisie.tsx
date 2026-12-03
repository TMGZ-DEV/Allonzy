import { useState } from 'react';
import { TextInput, View } from 'react-native';
import type { TextInputProps } from 'react-native';

import { useTheme } from '../theme';
import { Texte } from './Texte';

export interface ChampSaisieProps extends Omit<TextInputProps, 'style'> {
  libelle: string;
  /** Texte d'aide sous le champ, remplacé par le message d'erreur s'il y en a un. */
  aide?: string;
  erreur?: string;
}

/** Champ de saisie avec libellé visible, aide et message d'erreur. */
export function ChampSaisie({
  libelle,
  aide,
  erreur,
  onFocus,
  onBlur,
  ...reste
}: ChampSaisieProps) {
  const theme = useTheme();
  const [actif, setActif] = useState(false);
  const message = erreur ?? aide;

  const couleurContour = erreur
    ? theme.couleurs.erreur
    : actif
      ? theme.couleurs.primaire
      : theme.couleurs.bordureChamp;

  return (
    <View style={{ gap: theme.espacements.xs }}>
      <Texte variante="corpsFort">{libelle}</Texte>
      <TextInput
        accessibilityLabel={libelle}
        accessibilityHint={message}
        placeholderTextColor={theme.couleurs.texteSecondaire}
        maxFontSizeMultiplier={theme.echelleTexteMax}
        onFocus={(e) => {
          setActif(true);
          onFocus?.(e);
        }}
        onBlur={(e) => {
          setActif(false);
          onBlur?.(e);
        }}
        style={[
          theme.typographie.corps,
          {
            minHeight: theme.tailles.hauteurCommande,
            paddingHorizontal: theme.espacements.m,
            borderRadius: theme.rayons.petit,
            borderWidth: actif || erreur ? theme.tailles.traitEpais : theme.tailles.traitFin,
            borderColor: couleurContour,
            backgroundColor: theme.couleurs.surface,
            color: theme.couleurs.texte,
          },
        ]}
        {...reste}
      />
      {message ? (
        <Texte
          variante="legende"
          couleur={erreur ? 'erreur' : 'texteSecondaire'}
          accessibilityLiveRegion={erreur ? 'polite' : 'none'}
        >
          {message}
        </Texte>
      ) : null}
    </View>
  );
}
