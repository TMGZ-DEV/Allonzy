import { type ReactNode, useMemo, useState } from 'react';
import { Image, Linking, PanResponder, Pressable, View } from 'react-native';

import { Texte } from '../composants';
import { theme } from '../theme';
import {
  cadrer,
  type Coordonnees,
  COTE_TUILE,
  type Pixel,
  positionDansVue,
  tuilesVisibles,
  versCoordonnees,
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

interface Vue {
  zoom: number;
  /** Centre de la vue en pixels du monde au zoom courant. */
  centre: Pixel;
}

export interface FondCarteProps {
  hauteur: number;
  /** Points à montrer au départ ; au moins un. */
  cadrage: readonly Coordonnees[];
  /** La vue est recadrée quand cette clé change. */
  cleCadrage: string;
  /** Annonce du bouton qui recadre la vue. */
  descriptionCadrer: string;
  /** Bandes du haut et du bas couvertes par le reste de l'écran : rien n'y est cadré. */
  sousTitre?: number;
  sousFiche?: number;
  /** Position touchée ; absent : toucher le fond ne fait rien. */
  onAppui?: (position: Coordonnees) => void;
  /** Marqueurs et tracés, placés dans la vue par `placer`. */
  children: (placer: (point: Coordonnees) => Pixel, largeur: number) => ReactNode;
}

/**
 * Fond de carte OpenStreetMap, sans dépendance : tuiles en images, déplacement au doigt, zoom par
 * les boutons « + » et « − ». Partagé par la carte des activités (T10.1) et le choix d'un lieu (US21).
 */
export function FondCarte({
  hauteur,
  cadrage,
  cleCadrage,
  descriptionCadrer,
  sousTitre = theme.espacements.e8,
  sousFiche = 0,
  onAppui,
  children,
}: FondCarteProps) {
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
        onPanResponderRelease: (_e, { dx, dy }) => {
          // Lus tout de suite : React Native remet le geste à zéro avant que React calcule la vue.
          setVue((courante) =>
            courante
              ? { ...courante, centre: { x: courante.centre.x - dx, y: courante.centre.y - dy } }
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
    const { centre, zoom } = cadrer(cadrage, l, visible, theme.tailles.marqueurChoisi / 2);
    const pixel = versPixel(centre, zoom);
    setVue({ zoom, centre: { x: pixel.x, y: pixel.y - (sousTitre - sousFiche) / 2 } });
  }

  // Cadrage changé (points rafraîchis, lieu trouvé) : la vue le suit, dès ce rendu.
  const [cleCadree, setCleCadree] = useState(cleCadrage);
  if (cleCadree !== cleCadrage) {
    setCleCadree(cleCadrage);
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
        // Largeur nulle : carte masquée un instant (clavier ouvert), la vue est gardée.
        if (l === largeur || l === 0) return;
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
      {vue && centre && onAppui ? (
        <Pressable
          testID="carte-appui"
          accessibilityRole="button"
          accessibilityLabel="Carte : touche un endroit pour poser le point"
          onPress={({ nativeEvent: { locationX, locationY } }) => {
            // Un lecteur d'écran active la carte sans position : le point va au centre de la vue.
            const touche = Number.isFinite(locationX) && Number.isFinite(locationY);
            const x = centre.x + (touche ? locationX - largeur / 2 : 0);
            const y = centre.y + (touche ? locationY - hauteur / 2 : 0);
            onAppui(versCoordonnees({ x, y }, vue.zoom));
          }}
          style={{ position: 'absolute', left: 0, top: 0, width: largeur, height: hauteur }}
        />
      ) : null}
      {vue && centre
        ? children((p) => positionDansVue(p, centre, vue.zoom, largeur, hauteur), largeur)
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
          description={descriptionCadrer}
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
