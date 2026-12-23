import { Pressable } from 'react-native';

import { theme } from '../theme';
import type { NomCouleur, VarianteTexte } from '../theme';
import { Texte } from './Texte';

const TONS: Record<
  'normal' | 'discret' | 'erreur',
  { variante: VarianteTexte; couleur: NomCouleur; hauteur: number }
> = {
  normal: { variante: 'corpsFort', couleur: 'encre', hauteur: theme.tailles.zoneTactile },
  /** Bas de page, petit et gris (textes légaux). */
  discret: { variante: 'mention', couleur: 'texteSecondaire', hauteur: theme.tailles.lienDiscret },
  /** Reprise d'un échec, dans une ligne rouge. */
  erreur: { variante: 'detailFort', couleur: 'erreur', hauteur: theme.tailles.lienDiscret },
};

export interface LienProps {
  libelle: string;
  onPress: () => void;
  ton?: keyof typeof TONS;
  /** Annonce du lecteur d'écran, si le libellé ne suffit pas. */
  annonce?: string;
}

/** Action secondaire en texte souligné, zone tactile de 44 pt au moins. */
export function Lien({ libelle, onPress, ton = 'normal', annonce = libelle }: LienProps) {
  const { variante, couleur, hauteur } = TONS[ton];
  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={annonce}
      onPress={onPress}
      hitSlop={ton === 'normal' ? 0 : theme.espacements.e6}
      style={({ pressed }) => ({
        minHeight: hauteur,
        alignItems: 'center',
        justifyContent: 'center',
        opacity: pressed ? theme.opacites.appui : 1,
      })}
    >
      <Texte
        variante={variante}
        couleur={couleur}
        style={{ textDecorationLine: 'underline', textAlign: 'center' }}
      >
        {libelle}
      </Texte>
    </Pressable>
  );
}
