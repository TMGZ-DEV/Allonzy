import { Pressable, View } from 'react-native';
import type { ReactNode } from 'react';

import { useTheme } from '../theme';
import { Texte } from './Texte';

export interface ElementListeProps {
  titre: string;
  sousTitre?: string;
  /** Élément à gauche, par exemple un Avatar. */
  gauche?: ReactNode;
  /** Élément à droite, par exemple un montant. */
  droite?: ReactNode;
  onPress?: () => void;
  /** Ligne à cocher : annoncée comme case à cocher, dans cet état. */
  coche?: boolean;
}

/** Ligne de liste : titre, sous-titre et éléments optionnels à gauche et à droite. */
export function ElementListe({
  titre,
  sousTitre,
  gauche,
  droite,
  onPress,
  coche,
}: ElementListeProps) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole={coche !== undefined ? 'checkbox' : onPress ? 'button' : undefined}
      accessibilityState={coche !== undefined ? { checked: coche } : undefined}
      disabled={!onPress}
      onPress={onPress}
      style={({ pressed }) => ({
        minHeight: theme.tailles.zoneTactile,
        paddingVertical: theme.espacements.m,
        paddingHorizontal: theme.tailles.margeEcran,
        flexDirection: 'row',
        alignItems: 'center',
        gap: theme.espacements.m,
        backgroundColor: theme.couleurs.surface,
        borderBottomWidth: theme.tailles.traitFin,
        borderBottomColor: theme.couleurs.bordure,
        opacity: pressed ? theme.opacites.appui : 1,
      })}
    >
      {gauche}
      <View style={{ flex: 1 }}>
        <Texte variante="corpsFort">{titre}</Texte>
        {sousTitre ? (
          <Texte variante="legende" couleur="texteSecondaire">
            {sousTitre}
          </Texte>
        ) : null}
      </View>
      {droite}
    </Pressable>
  );
}
