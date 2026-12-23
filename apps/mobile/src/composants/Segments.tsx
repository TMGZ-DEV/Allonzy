import { Pressable, View } from 'react-native';

import { theme } from '../theme';
import { Texte } from './Texte';

export interface SegmentsProps<T extends string> {
  options: readonly { valeur: T; libelle: string }[];
  valeur: T;
  onChange: (valeur: T) => void;
}

/** Choix exclusif entre quelques vues d'un même écran (ex. « Dépenses | Soldes »). */
export function Segments<T extends string>({ options, valeur, onChange }: SegmentsProps<T>) {
  return (
    <View
      accessibilityRole="tablist"
      style={{
        flexDirection: 'row',
        padding: theme.espacements.e4,
        borderRadius: theme.rayons.bulle,
        backgroundColor: theme.couleurs.pierre,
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
            hitSlop={theme.espacements.e4}
            onPress={() => {
              onChange(option.valeur);
            }}
            style={{
              flex: 1,
              minHeight: theme.tailles.segment,
              borderRadius: theme.rayons.segment,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: theme.couleurs[actif ? 'encre' : 'transparent'],
            }}
          >
            <Texte variante="bouton" couleur={actif ? 'blanc' : 'encre'}>
              {option.libelle}
            </Texte>
          </Pressable>
        );
      })}
    </View>
  );
}
