import { useRouter } from 'expo-router';
import { View } from 'react-native';

import { POLITIQUE_CONFIDENTIALITE } from '@allonzy/shared';

import { Ecran, Lien, Texte } from '../composants';
import { useTheme } from '../theme';

/**
 * Politique de confidentialité (T15.7), ouverte depuis l'accueil et depuis « Mon profil », avec
 * ou sans session. Même texte que la page publique servie par l'API (/confidentialite).
 */
export default function Confidentialite() {
  const router = useRouter();
  const theme = useTheme();
  const { misAJourLe, sections } = POLITIQUE_CONFIDENTIALITE;

  return (
    <Ecran>
      <Texte variante="titreEcran">Politique de confidentialité</Texte>
      <Texte variante="legende" couleur="texteSecondaire">
        Mise à jour le {misAJourLe.split('-').reverse().join('/')}
      </Texte>
      {sections.map(({ titre, paragraphes }) => (
        <View key={titre} style={{ gap: theme.espacements.s }}>
          <Texte variante="titreSection" accessibilityRole="header">
            {titre}
          </Texte>
          {paragraphes.map((paragraphe) => (
            <Texte key={paragraphe}>{paragraphe}</Texte>
          ))}
        </View>
      ))}
      <Lien
        libelle="Retour"
        onPress={() => {
          if (router.canGoBack()) router.back();
          else router.replace('/');
        }}
      />
    </Ecran>
  );
}
