import { Pressable, View } from 'react-native';

import { theme } from '../theme';
import type { NomCouleur } from '../theme';
import { Texte } from './Texte';

export interface PucesProps<T extends string> {
  options: readonly { valeur: T; libelle: string }[];
  /** Valeurs choisies. */
  selection: readonly T[];
  /** Absent : affichage seul, sans interaction. Sinon, toucher une puce la coche ou la décoche. */
  onBasculer?: (valeur: T) => void;
}

/** Suite de couleurs des puces de la maquette (centres d'intérêt du profil). */
const COULEURS: readonly NomCouleur[] = ['lilas', 'rose', 'menthe', 'jaune'];

/**
 * Puces à choix multiple (ex. centres d'intérêt). Affichées seules, chacune prend sa couleur ; à
 * cocher, la puce choisie est à l'encre et les autres en pierre.
 */
export function Puces<T extends string>({ options, selection, onBasculer }: PucesProps<T>) {
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: theme.espacements.e8 }}>
      {options.map((option, i) => {
        const choisie = selection.includes(option.valeur);
        const fond = onBasculer
          ? choisie
            ? 'encre'
            : 'pierre'
          : (COULEURS[i % COULEURS.length] ?? 'lilas');
        const style = {
          minHeight: onBasculer ? theme.tailles.zoneTactile : theme.tailles.puce,
          justifyContent: 'center' as const,
          paddingHorizontal: theme.espacements.e14,
          borderRadius: theme.rayons.onglet,
          backgroundColor: theme.couleurs[fond],
        };
        const libelle = (
          <Texte variante="texteMoyen" couleur={onBasculer && choisie ? 'blanc' : 'encre'}>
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
