import type { ReactNode } from 'react';
import { View } from 'react-native';

import { theme } from '../theme';
import type { NomCouleur } from '../theme';
import { Texte } from './Texte';

/** Petit polaroïd penché (galerie de l'accueil, voyage terminé) : photo ou dessin de 52 × 44. */
export function Polaroid({ rotation, children }: { rotation: string; children: ReactNode }) {
  return (
    <View
      style={{
        width: theme.tailles.polaroid,
        backgroundColor: theme.couleurs.blanc,
        padding: theme.espacements.e4,
        paddingBottom: theme.espacements.e14,
        boxShadow: theme.ombres.polaroid,
        transform: [{ rotate: rotation }],
      }}
    >
      {children}
    </View>
  );
}

export interface GrandPolaroidProps {
  rotation: string;
  decalage: number;
  adhesif: { couleur: NomCouleur; rotation: string };
  legende: string;
  children: ReactNode;
}

/** Polaroïd de l'écran de bienvenue : bout d'adhésif en haut, légende manuscrite en bas. */
export function GrandPolaroid({
  rotation,
  decalage,
  adhesif,
  legende,
  children,
}: GrandPolaroidProps) {
  return (
    <View
      style={{
        width: theme.tailles.polaroidGrand,
        backgroundColor: theme.couleurs.blanc,
        padding: theme.espacements.e6,
        paddingBottom: theme.espacements.e4,
        boxShadow: theme.ombres.polaroidGrand,
        transform: [{ rotate: rotation }, { translateY: decalage }],
      }}
    >
      {children}
      <View
        style={{
          position: 'absolute',
          top: theme.tailles.adhesifHaut,
          left: theme.tailles.adhesifGauche,
          width: theme.tailles.adhesifLargeur,
          height: theme.tailles.adhesifHauteur,
          backgroundColor: theme.couleurs[adhesif.couleur],
          transform: [{ rotate: adhesif.rotation }],
        }}
      />
      <Texte variante="legendePolaroid" style={{ textAlign: 'center' }} maxFontSizeMultiplier={1}>
        {legende}
      </Texte>
    </View>
  );
}
