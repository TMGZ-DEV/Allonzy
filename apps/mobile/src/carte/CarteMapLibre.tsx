import type { Position } from '@allonzy/shared';
import {
  Camera,
  type CameraRef,
  GeoJSONSource,
  Layer,
  Map as Carte,
  type MapRef,
  Marker,
} from '@maplibre/maplibre-react-native';
import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Linking, Pressable, View } from 'react-native';

import { Texte } from '../composants';
import { theme } from '../theme';
import type { FondCarteProps } from './FondCarte';
import {
  cadrer,
  ECART_ZOOM_MAPLIBRE,
  versCoordonnees,
  versPixel,
  ZOOM_MAX,
  ZOOM_MIN,
} from './projection';
import { styleCarte } from './styleCarte';

const URL_DROITS = 'https://www.openstreetmap.org/copyright';
/** Sans carte complète après ce délai, l'écran dit que la connexion est en cause. */
const DELAI_CHARGEMENT = 12_000;
const ZOOM_MAPLIBRE_MIN = ZOOM_MIN - ECART_ZOOM_MAPLIBRE;
const ZOOM_MAPLIBRE_MAX = ZOOM_MAX + 1;

type LngLat = [longitude: number, latitude: number];
const versLngLat = ({ latitude, longitude }: Position): LngLat => [longitude, latitude];

/** Position touchée, arrondie à environ 10 cm ; la carte se répète d'est en ouest. */
function versPosition([longitude, latitude]: readonly [number, number]): Position {
  const arrondi = (degres: number) => Math.round(degres * 1e6) / 1e6;
  return {
    latitude: arrondi(latitude),
    longitude: arrondi(((((longitude + 180) % 360) + 360) % 360) - 180),
  };
}

/** Carte MapLibre : déplacement et zoom au doigt, boutons « + », « − » et recadrer. */
export function CarteMapLibre({
  hauteur,
  cadrage,
  cleCadrage,
  descriptionCadrer,
  sousTitre = theme.espacements.e8,
  sousFiche = 0,
  onAppui,
  marqueurs,
  traces = [],
}: FondCarteProps) {
  const carte = useRef<MapRef>(null);
  const camera = useRef<CameraRef>(null);
  const [largeur, setLargeur] = useState(0);
  /** Zoom visé : deux appuis rapides sur « + » comptent double. */
  const zoom = useRef(0);
  const lecteurEcran = useLecteurEcran();
  const [etat, setEtat] = useState<'chargement' | 'prete' | 'echec'>('chargement');

  useEffect(() => {
    if (etat !== 'chargement' || largeur === 0) return;
    const minuteur = setTimeout(() => {
      setEtat('echec');
    }, DELAI_CHARGEMENT);
    return () => {
      clearTimeout(minuteur);
    };
  }, [etat, largeur]);

  /** Vue qui montre tout le cadrage entre les bandes couvertes. */
  function vueCadree(l: number): { center: LngLat; zoom: number } {
    const visible = hauteur - sousTitre - sousFiche;
    const vue = cadrer(cadrage, l, visible, theme.tailles.marqueurChoisi / 2);
    const pixel = versPixel(vue.centre, vue.zoom);
    const centre = versCoordonnees(
      { x: pixel.x, y: pixel.y - (sousTitre - sousFiche) / 2 },
      vue.zoom,
    );
    return { center: versLngLat(centre), zoom: vue.zoom - ECART_ZOOM_MAPLIBRE };
  }

  function recadrer() {
    const vue = vueCadree(largeur);
    zoom.current = vue.zoom;
    camera.current?.easeTo(vue);
  }

  // Cadrage changé (points rafraîchis, lieu trouvé) : la vue le suit. Rien d'autre ne la déplace.
  const cleCadree = useRef(cleCadrage);
  useEffect(() => {
    if (cleCadree.current === cleCadrage || largeur === 0) return;
    cleCadree.current = cleCadrage;
    recadrer();
  });

  function zoomer(delta: 1 | -1) {
    zoom.current = Math.min(ZOOM_MAPLIBRE_MAX, Math.max(ZOOM_MAPLIBRE_MIN, zoom.current + delta));
    camera.current?.zoomTo(zoom.current, { duration: 250 });
  }

  return (
    <View
      style={{ height: hauteur, overflow: 'hidden', backgroundColor: theme.couleurs.fond }}
      testID="carte"
      onLayout={(e) => {
        const l = Math.round(e.nativeEvent.layout.width);
        // Largeur nulle : carte masquée un instant (clavier ouvert), la vue est gardée.
        if (l === 0 || largeur > 0) return;
        zoom.current = vueCadree(l).zoom;
        cleCadree.current = cleCadrage;
        setLargeur(l);
      }}
    >
      {largeur > 0 ? (
        <Carte
          ref={carte}
          testID="carte-fond"
          style={{ flex: 1 }}
          mapStyle={styleCarte}
          // La vue par défaut d'Android ignore les coins arrondis et passe devant les feuilles.
          androidView="texture"
          // À écrire : sans elle, Android laisse la page défiler quand on glisse la carte.
          dragPan
          touchRotate={false}
          touchPitch={false}
          compass={false}
          logo={false}
          // La mention légale est écrite en toutes lettres ci-dessous.
          attribution={false}
          onPress={(e) => {
            onAppui?.(versPosition(e.nativeEvent.lngLat));
          }}
          onRegionDidChange={(e) => {
            zoom.current = e.nativeEvent.zoom;
          }}
          onDidFinishRenderingMapFully={() => {
            setEtat('prete');
          }}
          onDidFailLoadingMap={() => {
            setEtat('echec');
          }}
        >
          <Camera
            ref={camera}
            initialViewState={vueCadree(largeur)}
            minZoom={ZOOM_MAPLIBRE_MIN}
            maxZoom={ZOOM_MAPLIBRE_MAX}
          />
          {traces.length > 0 ? (
            <GeoJSONSource
              id="trajets"
              testID="carte-trajets"
              data={{
                type: 'Feature',
                properties: {},
                geometry: {
                  type: 'MultiLineString',
                  coordinates: traces.map((trace) => trace.map(versLngLat)),
                },
              }}
            >
              <Layer
                id="trajets-pointilles"
                type="line"
                layout={{ 'line-cap': 'round', 'line-join': 'round' }}
                paint={{
                  'line-color': theme.couleurs.encre,
                  'line-width': 2.5,
                  // En largeurs de trait.
                  'line-dasharray': [0.8, 2.8],
                }}
              />
            </GeoJSONSource>
          ) : null}
          {marqueurs.map(({ cle, position, element }) => (
            <Marker key={cle} id={cle} lngLat={versLngLat(position)}>
              {element}
            </Marker>
          ))}
        </Carte>
      ) : null}
      {onAppui && lecteurEcran ? (
        <Pressable
          testID="carte-appui"
          accessibilityRole="button"
          accessibilityLabel="Carte : poser le point au centre"
          onPress={() => {
            void carte.current?.getCenter().then((centre) => {
              onAppui(versPosition(centre));
            });
          }}
          style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 }}
        />
      ) : null}
      {etat === 'echec' ? (
        <View
          pointerEvents="none"
          style={{
            position: 'absolute',
            left: theme.tailles.margeEcran,
            right: theme.tailles.margeEcran + theme.tailles.zoneTactile + theme.espacements.e8,
            top: sousTitre,
            padding: theme.espacements.e10,
            borderRadius: theme.rayons.bouton,
            backgroundColor: theme.couleurs.fond,
          }}
        >
          <Texte variante="detail" accessibilityRole="alert">
            Le fond de carte ne se charge pas. Vérifie ta connexion.
          </Texte>
        </View>
      ) : null}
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
        <BoutonCarte libelle="⤢" description={descriptionCadrer} onPress={recadrer} />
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
          OpenFreeMap © OpenMapTiles, données OpenStreetMap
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

/** TalkBack ou VoiceOver actif : la carte native ne reçoit alors pas de position touchée. */
function useLecteurEcran(): boolean {
  const [actif, setActif] = useState(false);
  useEffect(() => {
    void AccessibilityInfo.isScreenReaderEnabled().then(setActif);
    const abonnement = AccessibilityInfo.addEventListener('screenReaderChanged', setActif);
    return () => {
      abonnement.remove();
    };
  }, []);
  return actif;
}
