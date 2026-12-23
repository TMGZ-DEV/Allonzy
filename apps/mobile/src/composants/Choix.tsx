import { Pressable, View } from 'react-native';

import { theme } from '../theme';
import { Texte } from './Texte';

export interface ChoixProps<T extends string> {
  /** Libellé visible au-dessus des pastilles, ex. « Payé par ». */
  libelle: string;
  options: readonly { valeur: T; libelle: string }[];
  /** Valeur choisie ; absente tant que rien ne l'est. */
  valeur: T | undefined;
  onChange: (valeur: T) => void;
  aide?: string;
  erreur?: string;
}

/** Pastilles d'une ligne de la maquette ; au-delà, elles gardent leur largeur sans s'étirer. */
const PAR_LIGNE = 5;
/** Au-delà de ce nombre de lettres, la pastille s'élargit au lieu de couper le nom. */
const LETTRES_MAX = 7;

/** Choix d'une seule valeur parmi des pastilles, ex. le payeur d'une dépense. */
export function Choix<T extends string>({
  libelle,
  options,
  valeur,
  onChange,
  aide,
  erreur,
}: ChoixProps<T>) {
  const message = erreur ?? aide;
  return (
    <View style={{ gap: theme.espacements.e6 }}>
      <Texte variante="detailFort">{libelle}</Texte>
      <View
        accessibilityRole="radiogroup"
        accessibilityLabel={libelle}
        style={{ flexDirection: 'row', flexWrap: 'wrap', gap: theme.espacements.e6 }}
      >
        {options.map((option) => {
          const choisie = option.valeur === valeur;
          const long = Array.from(option.libelle).length > LETTRES_MAX;
          return (
            <Pressable
              key={option.valeur}
              accessibilityRole="radio"
              accessibilityLabel={option.libelle}
              accessibilityState={{ checked: choisie }}
              onPress={() => {
                onChange(option.valeur);
              }}
              style={({ pressed }) => ({
                flexGrow: options.length > PAR_LIGNE ? 0 : 1,
                flexBasis: long ? 'auto' : theme.tailles.payeur,
                maxWidth: '100%',
                minHeight: theme.tailles.zoneTactile,
                paddingHorizontal: long ? theme.espacements.e12 : 0,
                borderRadius: theme.rayons.onglet,
                backgroundColor: theme.couleurs[choisie ? 'encre' : 'pierre'],
                alignItems: 'center',
                justifyContent: 'center',
                opacity: pressed ? theme.opacites.appui : 1,
              })}
            >
              <Texte variante="bouton" couleur={choisie ? 'blanc' : 'encre'} numberOfLines={1}>
                {option.libelle}
              </Texte>
            </Pressable>
          );
        })}
      </View>
      {message ? (
        <Texte variante="detail" couleur={erreur ? 'erreur' : 'texteSecondaire'}>
          {message}
        </Texte>
      ) : null}
    </View>
  );
}
