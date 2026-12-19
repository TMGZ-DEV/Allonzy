import { Pressable, View } from 'react-native';

import { useTheme } from '../theme';
import { Texte } from './Texte';

export interface SegmentsProps<T extends string> {
  options: readonly { valeur: T; libelle: string }[];
  valeur: T;
  onChange: (valeur: T) => void;
}

/** Choix exclusif entre quelques vues d'un même écran (ex. « Dépenses | Soldes »). */
export function Segments<T extends string>({ options, valeur, onChange }: SegmentsProps<T>) {
  const theme = useTheme();
  return (
    <View
      accessibilityRole="tablist"
      style={{
        flexDirection: 'row',
        gap: theme.espacements.xs,
        padding: theme.espacements.xs,
        marginBottom: theme.espacements.l,
        borderRadius: theme.rayons.moyen,
        backgroundColor: theme.couleurs.surface,
        borderWidth: theme.tailles.traitFin,
        borderColor: theme.couleurs.bordureChamp,
      }}
    >
      {options.map((option) => {
        const actif = option.valeur === valeur;
        return (
          <Pressable
            key={option.valeur}
            accessibilityRole="tab"
            accessibilityLabel={option.libelle}
            accessibilityState={{ selected: actif }}
            onPress={() => {
              onChange(option.valeur);
            }}
            style={{
              flex: 1,
              minHeight: theme.tailles.hauteurCommande,
              borderRadius: theme.rayons.petit,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: actif ? theme.couleurs.primaire : theme.couleurs.surface,
            }}
          >
            <Texte variante="bouton" couleur={actif ? 'surPrimaire' : 'texteSecondaire'}>
              {option.libelle}
            </Texte>
          </Pressable>
        );
      })}
    </View>
  );
}
