import type { SectionPolitique } from '@allonzy/shared';
import { View } from 'react-native';

import { Texte } from '../composants';
import { theme } from '../theme';

export interface TexteLegalProps {
  titre: string;
  document: { misAJourLe: string; sections: readonly SectionPolitique[] };
}

/**
 * Titre, date de mise à jour et sections d'un texte légal : politique de confidentialité (T15.7)
 * ou conditions d'utilisation (T15.8). À placer dans un `Ecran`.
 */
export function TexteLegal({ titre, document: { misAJourLe, sections } }: TexteLegalProps) {
  return (
    <>
      <Texte variante="titreMessages" accessibilityRole="header">
        {titre}
      </Texte>
      <Texte variante="detail" couleur="texteSecondaire">
        Mise à jour le {misAJourLe.split('-').reverse().join('/')}
      </Texte>
      {sections.map(({ titre: titreSection, paragraphes }) => (
        <View key={titreSection} style={{ gap: theme.espacements.e8 }}>
          <Texte variante="titreSection" accessibilityRole="header">
            {titreSection}
          </Texte>
          {paragraphes.map((paragraphe) => (
            <Texte key={paragraphe}>{paragraphe}</Texte>
          ))}
        </View>
      ))}
    </>
  );
}
