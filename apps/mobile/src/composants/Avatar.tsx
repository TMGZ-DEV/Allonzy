import { View } from 'react-native';

import { useTheme } from '../theme';
import { Texte } from './Texte';

/** Initiales d'un nom : première lettre des deux premiers mots, en majuscules (« ? » si vide). */
export function initiales(nom: string): string {
  const mots = nom
    .trim()
    .split(/[\s-]+/u)
    .filter(Boolean);
  const lettres = mots
    .slice(0, 2)
    .map((mot) => Array.from(mot)[0] ?? '')
    .join('');
  return lettres.toLocaleUpperCase('fr-FR') || '?';
}

export interface AvatarProps {
  nom: string;
}

/** Avatar rond à initiales, en attendant les photos de profil. */
export function Avatar({ nom }: AvatarProps) {
  const theme = useTheme();
  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={nom}
      style={{
        width: theme.tailles.avatar,
        height: theme.tailles.avatar,
        borderRadius: theme.rayons.rond,
        backgroundColor: theme.couleurs.primaire,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      {/* Deux lettres en 16 pt agrandies 1,5 fois tiennent encore dans 44 pt. */}
      <Texte variante="corpsFort" couleur="surPrimaire" importantForAccessibility="no">
        {initiales(nom)}
      </Texte>
    </View>
  );
}
