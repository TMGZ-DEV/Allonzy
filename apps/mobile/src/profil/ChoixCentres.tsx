import { CENTRES_INTERET, type CentreInteret } from '@allonzy/shared';
import { View } from 'react-native';

import { Puces, Texte } from '../composants';
import { theme } from '../theme';

const OPTIONS = CENTRES_INTERET.map(({ cle, libelle }) => ({ valeur: cle, libelle }));

/** Centres d'intérêt choisis (T01.3), une couleur par puce, sur « Mon profil ». */
export function CentresChoisis({ centres }: { centres: readonly CentreInteret[] }) {
  if (centres.length === 0) {
    return <Texte couleur="texteSecondaire">Aucun centre d’intérêt choisi.</Texte>;
  }
  return (
    <Puces options={OPTIONS.filter(({ valeur }) => centres.includes(valeur))} selection={centres} />
  );
}

export interface ChoixCentresProps {
  selection: readonly CentreInteret[];
  onChange: (selection: CentreInteret[]) => void;
}

/** Liste complète des centres d'intérêt, à cocher dans « Modifier mon profil ». */
export function ChoixCentres({ selection, onChange }: ChoixCentresProps) {
  return (
    <View style={{ gap: theme.espacements.e6 }}>
      <Texte variante="detailFort">Centres d’intérêt</Texte>
      <Puces
        options={OPTIONS}
        selection={selection}
        onBasculer={(cle) => {
          onChange(
            selection.includes(cle) ? selection.filter((c) => c !== cle) : [...selection, cle],
          );
        }}
      />
    </View>
  );
}
