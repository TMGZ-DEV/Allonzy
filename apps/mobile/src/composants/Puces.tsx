import { Pressable, View } from 'react-native';

import { useTheme } from '../theme';
import { Texte } from './Texte';

export interface PucesProps<T extends string> {
  options: readonly { valeur: T; libelle: string }[];
  /** Valeurs choisies. */
  selection: readonly T[];
  /** Absent : affichage seul, sans interaction. Sinon, toucher une puce la coche ou la décoche. */
  onBasculer?: (valeur: T) => void;
}

/**
 * Puces à choix multiple (ex. centres d'intérêts). Puce choisie pleine (primaire), puce libre
 * entourée ; rayon `petit`, comme le veut docs/design/identite.md.
 */
export function Puces<T extends string>({ options, selection, onBasculer }: PucesProps<T>) {
  const theme = useTheme();
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: theme.espacements.s }}>
      {options.map((option) => {
        const choisie = selection.includes(option.valeur);
        const style = {
          minHeight: onBasculer ? theme.tailles.zoneTactile : undefined,
          justifyContent: 'center' as const,
          paddingHorizontal: theme.espacements.m,
          paddingVertical: theme.espacements.xs,
          borderRadius: theme.rayons.petit,
          borderWidth: theme.tailles.traitFin,
          borderColor: choisie ? theme.couleurs.primaire : theme.couleurs.bordureChamp,
          backgroundColor: choisie ? theme.couleurs.primaire : theme.couleurs.surface,
        };
        const libelle = (
          <Texte variante="legende" couleur={choisie ? 'surPrimaire' : 'texte'}>
            {option.libelle}
          </Texte>
        );
        return onBasculer ? (
          <Pressable
            key={option.valeur}
            accessibilityRole="checkbox"
            accessibilityLabel={option.libelle}
            accessibilityState={{ checked: choisie }}
            onPress={() => {
              onBasculer(option.valeur);
            }}
            style={style}
          >
            {libelle}
          </Pressable>
        ) : (
          <View key={option.valeur} style={style}>
            {libelle}
          </View>
        );
      })}
    </View>
  );
}
