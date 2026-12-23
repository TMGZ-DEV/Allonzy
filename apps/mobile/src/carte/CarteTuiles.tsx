import type { PointCarte, PointTrace } from '@allonzy/shared';
import { Pressable } from 'react-native';
import Svg, { Polyline } from 'react-native-svg';

import { Texte, useHautEcran } from '../composants';
import { theme } from '../theme';
import { FondCarte } from './FondCarte';

export const cleDuPoint = (p: PointCarte) => `${p.source}-${p.id}`;

export interface CarteTuilesProps {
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
export function CarteTuiles({ points, selection, onSelection, traces = [] }: CarteTuilesProps) {
  const hauteur = theme.tailles.hauteurCarte;
  // Le titre couvre le haut de la carte et la fiche son bas : les lieux se cadrent entre les deux.
  const sousTitre = useHautEcran() + theme.tailles.zoneTactile + theme.espacements.e8;
  return (
    <FondCarte
      hauteur={hauteur}
      cadrage={points}
      cleCadrage={points.map(cleDuPoint).join('|')}
      descriptionCadrer="Voir tous les lieux"
      sousTitre={sousTitre}
      sousFiche={-theme.tailles.remonteeFiche}
    >
      {(placer, largeur) => (
        <>
          {traces.length > 0 ? (
            <Svg
              testID="carte-trajets"
              width={largeur}
              height={hauteur}
              pointerEvents="none"
              style={{ position: 'absolute', left: 0, top: 0 }}
            >
              {traces.map((trace, i) => (
                <Polyline
                  key={String(i)}
                  points={trace
                    .map(([latitude, longitude]) => {
                      const p = placer({ latitude, longitude });
                      return `${p.x.toFixed(1)},${p.y.toFixed(1)}`;
                    })
                    .join(' ')}
                  fill="none"
                  stroke={theme.couleurs.encre}
                  strokeWidth={2.5}
                  strokeDasharray="2 7"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              ))}
            </Svg>
          ) : null}
          {points.map((point, i) => {
            const p = placer(point);
            const choisi = selection === cleDuPoint(point);
            const cote = theme.tailles[choisi ? 'marqueurChoisi' : 'marqueur'];
            return (
              <Pressable
                key={cleDuPoint(point)}
                testID={`marqueur-${cleDuPoint(point)}`}
                accessibilityRole="button"
                accessibilityLabel={`${point.titre}, ${point.lieu}`}
                accessibilityState={{ selected: choisi }}
                hitSlop={theme.espacements.e8}
                onPress={() => {
                  onSelection(point);
                }}
                style={{
                  position: 'absolute',
                  left: p.x - cote / 2,
                  top: p.y - cote / 2,
                  width: cote,
                  height: cote,
                  borderRadius: theme.rayons.rond,
                  backgroundColor: theme.couleurs[choisi ? 'corail' : 'encre'],
                  borderWidth: choisi ? theme.tailles.traitEpais : 0,
                  borderColor: theme.couleurs.encre,
                  alignItems: 'center',
                  justifyContent: 'center',
                  zIndex: choisi ? 1 : 0,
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
            );
          })}
        </>
      )}
    </FondCarte>
  );
}
