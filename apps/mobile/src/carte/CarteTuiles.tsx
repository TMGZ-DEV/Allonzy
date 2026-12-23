import type { PointCarte, PointTrace } from '@allonzy/shared';
import { useMemo, useState } from 'react';
import { Image, Linking, PanResponder, Pressable, View } from 'react-native';
import Svg, { Polyline } from 'react-native-svg';

import { Texte, useHautEcran } from '../composants';
import { theme } from '../theme';
import {
  cadrer,
  COTE_TUILE,
  type Pixel,
  positionDansVue,
  tuilesVisibles,
  versPixel,
  ZOOM_MAX,
  ZOOM_MIN,
} from './projection';

/** Tuiles d'OpenStreetMap : gratuites, sans compte ; attribution affichée sur la carte. */
const URL_TUILES = 'https://tile.openstreetmap.org';
/** Agent exigé par la politique d'usage des tuiles d'OpenStreetMap : il identifie l'application. */
const AGENT_TUILES = 'Allonzy/0.0 (application de voyages en groupe)';
const URL_DROITS = 'https://www.openstreetmap.org/copyright';
/** Déplacement minimal, en points, avant qu'un glissement ne devienne un déplacement de la carte. */
const SEUIL_GLISSEMENT = 6;

export const cleDuPoint = (p: PointCarte) => `${p.source}-${p.id}`;

interface Vue {
  zoom: number;
  /** Centre de la vue en pixels du monde au zoom courant. */
  centre: Pixel;
}

export interface CarteTuilesProps {
  points: PointCarte[];
  /** Clé du point touché (`cleDuPoint`), mis en avant. */
  selection: string | null;
  onSelection: (point: PointCarte) => void;
  /** Tracés des trajets entre activités (T10.2), dessinés sous les marqueurs. */
  traces?: PointTrace[][];
}

/**
 * Carte OpenStreetMap des activités (T10.1), sans dépendance : tuiles en images, un marqueur par
 * point (corail et plus grand pour le lieu choisi, noir sinon), tracés des trajets (T10.2) en
 * pointillé sous les marqueurs. Cadrée d'abord sur tous les points ; se déplace au
 * doigt, se zoome par les boutons « + » et « − ».
 */
export function CarteTuiles({ points, selection, onSelection, traces = [] }: CarteTuilesProps) {
  const hauteur = theme.tailles.hauteurCarte;
  // Le titre couvre le haut de la carte et la fiche son bas : les lieux se cadrent entre les deux.
  const sousTitre = useHautEcran() + theme.tailles.zoneTactile + theme.espacements.e8;
  const sousFiche = -theme.tailles.remonteeFiche;
  const [largeur, setLargeur] = useState(0);
  const [vue, setVue] = useState<Vue | null>(null);
  const [decalage, setDecalage] = useState<Pixel>({ x: 0, y: 0 });

  // Glissement : décalage provisoire pendant le geste, reporté sur le centre au lâcher.
  const glissement = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_e, g) => Math.abs(g.dx) + Math.abs(g.dy) > SEUIL_GLISSEMENT,
        onPanResponderTerminationRequest: () => false,
        onPanResponderMove: (_e, g) => {
          setDecalage({ x: g.dx, y: g.dy });
        },
        onPanResponderRelease: (_e, g) => {
          setVue((courante) =>
            courante
              ? {
                  ...courante,
                  centre: { x: courante.centre.x - g.dx, y: courante.centre.y - g.dy },
                }
              : courante,
          );
          setDecalage({ x: 0, y: 0 });
        },
        onPanResponderTerminate: () => {
          setDecalage({ x: 0, y: 0 });
        },
      }),
    [],
  );

  function cadrerTout(l: number) {
    const visible = hauteur - sousTitre - sousFiche;
    const { centre, zoom } = cadrer(points, l, visible, theme.tailles.marqueurChoisi / 2);
    const pixel = versPixel(centre, zoom);
    setVue({ zoom, centre: { x: pixel.x, y: pixel.y - (sousTitre - sousFiche) / 2 } });
  }

  // Points ajoutés ou retirés (rafraîchissement) : la vue est recadrée sur tous, dès ce rendu.
  const clesPoints = points.map(cleDuPoint).join('|');
  const [clesCadrees, setClesCadrees] = useState(clesPoints);
  if (clesCadrees !== clesPoints) {
    setClesCadrees(clesPoints);
    if (largeur > 0) cadrerTout(largeur);
  }

  function zoomer(delta: 1 | -1) {
    if (!vue) return;
    const zoom = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, vue.zoom + delta));
    const facteur = 2 ** (zoom - vue.zoom);
    setVue({ zoom, centre: { x: vue.centre.x * facteur, y: vue.centre.y * facteur } });
  }

  const centre = vue ? { x: vue.centre.x - decalage.x, y: vue.centre.y - decalage.y } : null;

  return (
    <View
      style={{
        height: hauteur,
        overflow: 'hidden',
        backgroundColor: theme.couleurs.pierre,
      }}
      testID="carte-tuiles"
      onLayout={(e) => {
        const l = Math.round(e.nativeEvent.layout.width);
        if (l === largeur) return;
        setLargeur(l);
        cadrerTout(l);
      }}
      {...glissement.panHandlers}
    >
      {vue && centre
        ? tuilesVisibles(centre, vue.zoom, largeur, hauteur).map((t) => (
            <Image
              key={`${String(t.z)}:${String(t.colonne)}:${String(t.y)}`}
              accessible={false}
              source={{
                uri: `${URL_TUILES}/${String(t.z)}/${String(t.x)}/${String(t.y)}.png`,
                headers: { 'User-Agent': AGENT_TUILES },
              }}
              style={{
                position: 'absolute',
                left: t.gauche,
                top: t.haut,
                width: COTE_TUILE,
                height: COTE_TUILE,
              }}
            />
          ))
        : null}
      {vue && centre && traces.length > 0 ? (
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
                  const p = positionDansVue(
                    { latitude, longitude },
                    centre,
                    vue.zoom,
                    largeur,
                    hauteur,
                  );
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
      {vue && centre
        ? points.map((point, i) => {
            const p = positionDansVue(point, centre, vue.zoom, largeur, hauteur);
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
          })
        : null}
      <View
        style={{
          position: 'absolute',
          top: sousTitre,
          right: theme.tailles.margeEcran,
          gap: theme.espacements.e4,
        }}
      >
        <BoutonCarte
          libelle="+"
          description="Zoomer"
          onPress={() => {
            zoomer(1);
          }}
        />
        <BoutonCarte
          libelle="−"
          description="Dézoomer"
          onPress={() => {
            zoomer(-1);
          }}
        />
        <BoutonCarte
          libelle="⤢"
          description="Voir tous les lieux"
          onPress={() => {
            cadrerTout(largeur);
          }}
        />
      </View>
      <Pressable
        accessibilityRole="link"
        onPress={() => {
          void Linking.openURL(URL_DROITS);
        }}
        style={{
          position: 'absolute',
          left: 0,
          bottom: sousFiche,
          paddingHorizontal: theme.espacements.e4,
          backgroundColor: theme.couleurs.fond,
          borderTopRightRadius: theme.rayons.coin,
        }}
      >
        <Texte variante="mention" couleur="texteSecondaire">
          © contributeurs OpenStreetMap
        </Texte>
      </Pressable>
    </View>
  );
}

function BoutonCarte({
  libelle,
  description,
  onPress,
}: {
  libelle: string;
  description: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={description}
      onPress={onPress}
      style={({ pressed }) => ({
        width: theme.tailles.zoneTactile,
        height: theme.tailles.zoneTactile,
        borderRadius: theme.rayons.bouton,
        backgroundColor: theme.couleurs.fond,
        alignItems: 'center',
        justifyContent: 'center',
        opacity: pressed ? theme.opacites.appui : 1,
      })}
    >
      <Texte variante="boutonGrand">{libelle}</Texte>
    </Pressable>
  );
}
