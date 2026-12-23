// Projection Web Mercator des tuiles OpenStreetMap (T10.1) : passer d'une position GPS à un pixel
// de la carte et choisir les tuiles à afficher. Fonctions pures, testées sans écran.

/** Côté d'une tuile OpenStreetMap, en pixels. */
export const COTE_TUILE = 256;
export const ZOOM_MIN = 2;
export const ZOOM_MAX = 17;
/** Zoom d'un lieu seul : le quartier autour de lui. */
export const ZOOM_LIEU_SEUL = 14;
/** Limite de la projection : au-delà, les pôles partent à l'infini. */
const LATITUDE_MAX = 85.0511;

export interface Coordonnees {
  latitude: number;
  longitude: number;
}

/** Point en pixels dans la carte du monde entière au zoom donné (origine : coin nord-ouest). */
export interface Pixel {
  x: number;
  y: number;
}

export interface Tuile {
  /** Adresse de la tuile chez OpenStreetMap (x ramené dans le monde). */
  z: number;
  x: number;
  y: number;
  /** Colonne avant ce retour dans le monde : avec z et y, clé stable pendant un glissement. */
  colonne: number;
  /** Position de son coin haut gauche dans la vue, en pixels. */
  gauche: number;
  haut: number;
}

const tailleMonde = (zoom: number) => COTE_TUILE * 2 ** zoom;

export function versPixel({ latitude, longitude }: Coordonnees, zoom: number): Pixel {
  const lat = (Math.max(-LATITUDE_MAX, Math.min(LATITUDE_MAX, latitude)) * Math.PI) / 180;
  const monde = tailleMonde(zoom);
  return {
    x: ((longitude + 180) / 360) * monde,
    y: ((1 - Math.log(Math.tan(lat) + 1 / Math.cos(lat)) / Math.PI) / 2) * monde,
  };
}

/** Position GPS d'un pixel du monde, arrondie à environ 10 cm : l'inverse de `versPixel`. */
export function versCoordonnees({ x, y }: Pixel, zoom: number): Coordonnees {
  const monde = tailleMonde(zoom);
  // Le monde se répète d'est en ouest ; en hauteur, il s'arrête aux pôles.
  const part = (((x / monde) % 1) + 1) % 1;
  const n = Math.PI * (1 - 2 * Math.min(1, Math.max(0, y / monde)));
  const arrondi = (degres: number) => Math.round(degres * 1e6) / 1e6;
  return {
    latitude: arrondi((Math.atan(Math.sinh(n)) * 180) / Math.PI),
    longitude: arrondi(part * 360 - 180),
  };
}

/** Centre et zoom qui montrent tous les points dans une vue de `largeur` × `hauteur`, avec une marge. */
export function cadrer(
  points: readonly Coordonnees[],
  largeur: number,
  hauteur: number,
  marge: number,
): { centre: Coordonnees; zoom: number } {
  const lats = points.map((p) => p.latitude);
  const lons = points.map((p) => p.longitude);
  const nord = Math.max(...lats);
  const sud = Math.min(...lats);
  const est = Math.max(...lons);
  const ouest = Math.min(...lons);
  const centre = { latitude: (nord + sud) / 2, longitude: (est + ouest) / 2 };
  if (points.length <= 1 || (nord === sud && est === ouest)) {
    return { centre, zoom: ZOOM_LIEU_SEUL };
  }
  for (let zoom = ZOOM_MAX; zoom > ZOOM_MIN; zoom -= 1) {
    const no = versPixel({ latitude: nord, longitude: ouest }, zoom);
    const se = versPixel({ latitude: sud, longitude: est }, zoom);
    if (se.x - no.x + 2 * marge <= largeur && se.y - no.y + 2 * marge <= hauteur) {
      return { centre, zoom };
    }
  }
  return { centre, zoom: ZOOM_MIN };
}

/** Tuiles qui couvrent une vue centrée sur `centre` (en pixels du monde), sans sortir du monde en hauteur. */
export function tuilesVisibles(
  centre: Pixel,
  zoom: number,
  largeur: number,
  hauteur: number,
): Tuile[] {
  const gaucheVue = centre.x - largeur / 2;
  const hautVue = centre.y - hauteur / 2;
  const nombre = 2 ** zoom;
  const tuiles: Tuile[] = [];
  const yMin = Math.max(0, Math.floor(hautVue / COTE_TUILE));
  const yMax = Math.min(nombre - 1, Math.floor((hautVue + hauteur - 1) / COTE_TUILE));
  const xMin = Math.floor(gaucheVue / COTE_TUILE);
  const xMax = Math.floor((gaucheVue + largeur - 1) / COTE_TUILE);
  for (let y = yMin; y <= yMax; y += 1) {
    for (let x = xMin; x <= xMax; x += 1) {
      tuiles.push({
        z: zoom,
        // Le monde se répète d'est en ouest : la tuile -1 est la dernière.
        x: ((x % nombre) + nombre) % nombre,
        y,
        colonne: x,
        gauche: x * COTE_TUILE - gaucheVue,
        haut: y * COTE_TUILE - hautVue,
      });
    }
  }
  return tuiles;
}

/** Position dans la vue d'un point GPS, pour une vue centrée sur `centre` (en pixels du monde). */
export function positionDansVue(
  point: Coordonnees,
  centre: Pixel,
  zoom: number,
  largeur: number,
  hauteur: number,
): Pixel {
  const p = versPixel(point, zoom);
  // Le monde se répète d'est en ouest : la copie du point la plus proche du centre est la bonne.
  const monde = tailleMonde(zoom);
  const ecart = p.x - centre.x;
  return {
    x: ecart - Math.round(ecart / monde) * monde + largeur / 2,
    y: p.y - centre.y + hauteur / 2,
  };
}
