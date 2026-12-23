import type { PointCarte, PointTrace } from '@allonzy/shared';
import { Pressable } from 'react-native';

import { Texte, useHautEcran } from '../composants';
import { theme } from '../theme';
import { FondCarte } from './FondCarte';

export const cleDuPoint = (p: PointCarte) => `${p.source}-${p.id}`;

export interface CarteActivitesProps {
  points: PointCarte[];
  /** Clé du point touché (`cleDuPoint`), mis en avant. */
  selection: string | null;
  onSelection: (point: PointCarte) => void;
  /** Tracés des trajets entre activités (T10.2), dessinés sous les marqueurs. */
  traces?: PointTrace[][];
}

/**
 * Carte des activités (T10.1) : un marqueur par point (corail et plus grand pour le lieu choisi,
 * noir sinon), tracés des trajets (T10.2) en pointillé sous les marqueurs. Cadrée d'abord sur tous
 * les points.
 */
export function CarteActivites({
  points,
  selection,
  onSelection,
  traces = [],
}: CarteActivitesProps) {
  // Le titre couvre le haut de la carte et la fiche son bas : les lieux se cadrent entre les deux.
  const sousTitre = useHautEcran() + theme.tailles.zoneTactile + theme.espacements.e8;
  const marqueurs = points.map((point, i) => {
    const cle = cleDuPoint(point);
    const choisi = selection === cle;
    const cote = theme.tailles[choisi ? 'marqueurChoisi' : 'marqueur'];
    return {
      // Clé changée avec le choix : recréé, le marqueur se pose au bon endroit et au-dessus.
      cle: choisi ? `${cle}-choisi` : cle,
      choisi,
      position: point,
      element: (
        <Pressable
          testID={`marqueur-${cle}`}
          accessibilityRole="button"
          accessibilityLabel={`${point.titre}, ${point.lieu}`}
          accessibilityState={{ selected: choisi }}
          hitSlop={theme.espacements.e8}
          onPress={() => {
            onSelection(point);
          }}
          style={{
            width: cote,
            height: cote,
            borderRadius: theme.rayons.rond,
            backgroundColor: theme.couleurs[choisi ? 'corail' : 'encre'],
            borderWidth: choisi ? theme.tailles.traitEpais : 0,
            borderColor: theme.couleurs.encre,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Texte
            variante="corpsFort"
            couleur={choisi ? 'encre' : 'jaune'}
            maxFontSizeMultiplier={1}
          >
            {String(i + 1)}
          </Texte>
        </Pressable>
      ),
    };
  });
  return (
    <FondCarte
      hauteur={theme.tailles.hauteurCarte}
      cadrage={points}
      cleCadrage={points.map(cleDuPoint).join('|')}
      descriptionCadrer="Voir tous les lieux"
      sousTitre={sousTitre}
      sousFiche={-theme.tailles.remonteeFiche}
      traces={traces.map((trace) =>
        trace.map(([latitude, longitude]) => ({ latitude, longitude })),
      )}
      marqueurs={[...marqueurs.filter((m) => !m.choisi), ...marqueurs.filter((m) => m.choisi)]}
    />
  );
}
