import { ActivityIndicator, Pressable } from 'react-native';

import { useTheme } from '../theme';
import type { NomCouleur } from '../theme';
import { Texte } from './Texte';

export type VarianteBouton = 'primaire' | 'secondaire' | 'contour';

export interface BoutonProps {
  libelle: string;
  onPress: () => void;
  /** primaire : action principale ; secondaire : action de groupe mise en avant ; contour : action discrète. */
  variante?: VarianteBouton;
  desactive?: boolean;
  chargement?: boolean;
}

const couleursVariante: Record<VarianteBouton, { fond: NomCouleur; texte: NomCouleur }> = {
  primaire: { fond: 'primaire', texte: 'surPrimaire' },
  secondaire: { fond: 'secondaire', texte: 'surSecondaire' },
  contour: { fond: 'surface', texte: 'primaire' },
};

export function Bouton({
  libelle,
  onPress,
  variante = 'primaire',
  desactive = false,
  chargement = false,
}: BoutonProps) {
  const theme = useTheme();
  const { fond, texte } = couleursVariante[variante];
  const inactif = desactive || chargement;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={libelle}
      accessibilityState={{ disabled: inactif, busy: chargement }}
      disabled={inactif}
      onPress={onPress}
      style={({ pressed }) => ({
        minHeight: theme.tailles.hauteurCommande,
        paddingHorizontal: theme.espacements.xl,
        borderRadius: theme.rayons.moyen,
        backgroundColor: theme.couleurs[fond],
        borderWidth: variante === 'contour' ? theme.tailles.traitFin : 0,
        borderColor: theme.couleurs.bordureChamp,
        alignItems: 'center',
        justifyContent: 'center',
        opacity: desactive ? theme.opacites.desactive : pressed ? theme.opacites.appui : 1,
      })}
    >
      {chargement ? (
        <ActivityIndicator color={theme.couleurs[texte]} />
      ) : (
        <Texte variante="bouton" couleur={texte}>
          {libelle}
        </Texte>
      )}
    </Pressable>
  );
}
