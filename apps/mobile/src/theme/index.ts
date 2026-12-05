import { DMSans_400Regular } from '@expo-google-fonts/dm-sans/400Regular';
import { DMSans_500Medium } from '@expo-google-fonts/dm-sans/500Medium';
import { Roboto_500Medium } from '@expo-google-fonts/roboto/500Medium';
import { Nunito_700Bold } from '@expo-google-fonts/nunito/700Bold';
import { Nunito_800ExtraBold } from '@expo-google-fonts/nunito/800ExtraBold';
import { useFonts } from 'expo-font';
import { useColorScheme } from 'react-native';

import {
  couleursClaires,
  couleursSombres,
  echelleTexteMax,
  espacements,
  familles,
  marqueGoogle,
  opacites,
  rayons,
  tailles,
  typographie,
} from './jetons';
import type { Couleurs } from './jetons';

export * from './jetons';

export interface Theme {
  sombre: boolean;
  couleurs: Couleurs;
  espacements: typeof espacements;
  rayons: typeof rayons;
  tailles: typeof tailles;
  opacites: typeof opacites;
  typographie: typeof typographie;
  echelleTexteMax: number;
  marqueGoogle: typeof marqueGoogle;
}

const commun = {
  espacements,
  rayons,
  tailles,
  opacites,
  typographie,
  echelleTexteMax,
  marqueGoogle,
};

export const themeClair: Theme = { sombre: false, couleurs: couleursClaires, ...commun };
export const themeSombre: Theme = { sombre: true, couleurs: couleursSombres, ...commun };

/** Thème courant : suit le réglage clair / sombre du téléphone. */
export function useTheme(): Theme {
  return useColorScheme() === 'dark' ? themeSombre : themeClair;
}

/**
 * Charge Nunito, DM Sans et Roboto (bouton Google). Renvoie vrai quand l'écran peut s'afficher :
 * polices chargées, ou chargement en échec (on garde alors les polices du système).
 */
export function usePolices(): boolean {
  const [chargees, erreur] = useFonts({
    [familles.nunito700]: Nunito_700Bold,
    [familles.nunito800]: Nunito_800ExtraBold,
    [familles.dmSans400]: DMSans_400Regular,
    [familles.dmSans500]: DMSans_500Medium,
    [familles.roboto500]: Roboto_500Medium,
  });
  return chargees || erreur !== null;
}
