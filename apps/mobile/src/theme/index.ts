import { Caveat_400Regular } from '@expo-google-fonts/caveat/400Regular';
import { DMSans_400Regular } from '@expo-google-fonts/dm-sans/400Regular';
import { DMSans_500Medium } from '@expo-google-fonts/dm-sans/500Medium';
import { DMSans_700Bold } from '@expo-google-fonts/dm-sans/700Bold';
import { LeagueGothic_400Regular } from '@expo-google-fonts/league-gothic/400Regular';
import { Roboto_500Medium } from '@expo-google-fonts/roboto/500Medium';
import { useFonts } from 'expo-font';

import {
  couleurs,
  echelleTexteMax,
  echelleTitreMax,
  espacements,
  familles,
  marqueGoogle,
  ombres,
  opacites,
  rayons,
  rotations,
  tailles,
  typographie,
} from './jetons';

export * from './jetons';

/** Thème unique de l'application (pas de mode sombre). */
export const theme = {
  couleurs,
  espacements,
  rayons,
  tailles,
  rotations,
  ombres,
  opacites,
  typographie,
  echelleTexteMax,
  echelleTitreMax,
  marqueGoogle,
} as const;

export type Theme = typeof theme;

/**
 * Charge les polices. Renvoie vrai quand l'écran peut s'afficher : polices chargées, ou
 * chargement en échec (on garde alors les polices du système).
 */
export function usePolices(): boolean {
  const [chargees, erreur] = useFonts({
    [familles.titre]: LeagueGothic_400Regular,
    [familles.texte400]: DMSans_400Regular,
    [familles.texte500]: DMSans_500Medium,
    [familles.texte700]: DMSans_700Bold,
    [familles.manuscrit]: Caveat_400Regular,
    [familles.roboto500]: Roboto_500Medium,
  });
  return chargees || erreur !== null;
}
