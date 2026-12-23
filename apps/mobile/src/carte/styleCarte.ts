// Style de la carte aux couleurs d'Allonzy (US17) : papier, routes blanches, grands axes jaunes,
// parcs menthe, eau bleu ciel. Données OpenStreetMap au format OpenMapTiles, servies par OpenFreeMap.
import type { MapProps } from '@maplibre/maplibre-react-native';

import { theme } from '../theme';

type Style = Exclude<MapProps['mapStyle'], string>;
type Calque = Style['layers'][number];
/** Vrai si la propriété fait partie des valeurs. */
type Filtre = ['match', ['get', string] | ['geometry-type'], string[], boolean, boolean];
type Couleur = keyof typeof theme.couleurs;

const c = theme.couleurs;
const SOURCE = 'openmaptiles';
/** Polices servies par OpenFreeMap : celles de l'app ne sont pas au format des cartes. */
const NORMAL = ['Noto Sans Regular'];
const GRAS = ['Noto Sans Bold'];
const ITALIQUE = ['Noto Sans Italic'];
/** Nom français, sinon écrit en lettres latines (Kyoto plutôt que 京都市), sinon le nom local. */
const NOM: ['coalesce', ...['get', string][]] = [
  'coalesce',
  ['get', 'name:fr'],
  ['get', 'name:latin'],
  ['get', 'name'],
];

const classe = (...classes: string[]): Filtre => ['match', ['get', 'class'], classes, true, false];
const SURFACE: Filtre = ['match', ['geometry-type'], ['Polygon', 'MultiPolygon'], true, false];

const surface = (
  id: string,
  source: string,
  couleur: Couleur,
  filtre: Extract<Calque, { type: 'fill' }>['filter'] = SURFACE,
): Calque => ({
  id,
  type: 'fill',
  source: SOURCE,
  'source-layer': source,
  filter: filtre,
  paint: { 'fill-color': c[couleur] },
});

interface Route {
  id: string;
  classes: string[];
  couleur: Couleur;
  /** Zoom d'apparition. */
  zoom: number;
  /** Largeur au zoom d'apparition, à l'échelle d'un quartier (14) puis d'une rue (18). */
  largeurs: [number, number, number];
}

const ROUTES: Route[] = [
  {
    id: 'chemins',
    classes: ['service', 'track'],
    couleur: 'blanc',
    zoom: 14,
    largeurs: [0.5, 1, 8],
  },
  { id: 'rues', classes: ['minor'], couleur: 'blanc', zoom: 12, largeurs: [0.5, 2.5, 16] },
  {
    id: 'avenues',
    classes: ['secondary', 'tertiary'],
    couleur: 'blanc',
    zoom: 8,
    largeurs: [0.5, 4.5, 22],
  },
  { id: 'axes', classes: ['primary'], couleur: 'jaune', zoom: 10, largeurs: [0.8, 5, 26] },
  {
    id: 'voies-rapides',
    classes: ['motorway', 'trunk'],
    couleur: 'jaune',
    zoom: 5,
    largeurs: [0.5, 5, 26],
  },
];

/** Une route : `bord` élargit le trait pour dessiner son contour, posé dessous. */
const route = ({ id, classes, couleur, zoom, largeurs }: Route, bord: boolean): Calque => {
  const [depart, quartier, rue] = largeurs.map((l) => (bord ? l + 1.5 : l)) as Route['largeurs'];
  return {
    id: bord ? `${id}-bord` : id,
    type: 'line',
    source: SOURCE,
    'source-layer': 'transportation',
    minzoom: zoom,
    filter: classe(...classes),
    layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: {
      'line-color': bord ? c.traitSable : c[couleur],
      'line-width': [
        'interpolate',
        ['exponential', 1.4],
        ['zoom'],
        zoom,
        depart,
        zoom === 14 ? 15 : 14,
        quartier,
        18,
        rue,
      ],
    },
  };
};

const halo = { 'text-halo-color': c.fond, 'text-halo-width': 1.5 };

const localite = (
  id: string,
  classes: string[],
  zooms: [number, number],
  taille: number,
  police: string[],
): Calque => ({
  id,
  type: 'symbol',
  source: SOURCE,
  'source-layer': 'place',
  minzoom: zooms[0],
  maxzoom: zooms[1],
  filter: classe(...classes),
  layout: {
    'text-field': NOM,
    'text-font': police,
    'text-size': taille,
    'text-max-width': 8,
    'symbol-sort-key': ['get', 'rank'],
  },
  paint: { 'text-color': c.encre, ...halo },
});

export const styleCarte: Style = {
  version: 8,
  glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
  sources: { [SOURCE]: { type: 'vector', url: 'https://tiles.openfreemap.org/planet' } },
  layers: [
    { id: 'papier', type: 'background', paint: { 'background-color': c.fond } },
    surface('quartiers', 'landuse', 'sable', classe('school', 'hospital', 'industrial', 'railway')),
    surface('bois', 'landcover', 'menthe', classe('wood', 'grass')),
    surface('parcs', 'park', 'menthe'),
    surface('jardins', 'landuse', 'menthe', classe('cemetery', 'pitch')),
    surface('plages', 'landcover', 'sable', classe('sand')),
    surface('eau', 'water', 'ciel', ['!=', ['get', 'brunnel'], 'tunnel']),
    {
      id: 'rivieres',
      type: 'line',
      source: SOURCE,
      'source-layer': 'waterway',
      filter: ['!=', ['get', 'brunnel'], 'tunnel'],
      paint: {
        'line-color': c.ciel,
        'line-width': ['interpolate', ['exponential', 1.3], ['zoom'], 8, 0.5, 18, 8],
      },
    },
    surface('pistes', 'aeroway', 'sable'),
    { ...surface('batiments', 'building', 'sable'), minzoom: 14 } as Calque,
    {
      id: 'pietons',
      type: 'line',
      source: SOURCE,
      'source-layer': 'transportation',
      minzoom: 14,
      filter: classe('path', 'pedestrian'),
      paint: {
        'line-color': c.blanc,
        'line-width': ['interpolate', ['linear'], ['zoom'], 14, 1, 18, 5],
      },
    },
    surface('places', 'transportation', 'blanc'),
    {
      id: 'rails',
      type: 'line',
      source: SOURCE,
      'source-layer': 'transportation',
      minzoom: 10,
      filter: ['all', classe('rail', 'transit'), ['!=', ['get', 'brunnel'], 'tunnel']],
      paint: { 'line-color': c.traitSable, 'line-width': 1.2 },
    },
    // Tous les bords d'abord : les carrefours restent ouverts.
    ...ROUTES.map((r) => route(r, true)),
    ...ROUTES.map((r) => route(r, false)),
    {
      id: 'frontieres',
      type: 'line',
      source: SOURCE,
      'source-layer': 'boundary',
      filter: ['all', ['==', ['get', 'admin_level'], 2], ['!=', ['get', 'maritime'], 1]],
      paint: { 'line-color': c.route, 'line-width': 1, 'line-dasharray': [3, 2] },
    },
    {
      id: 'noms-rues',
      type: 'symbol',
      source: SOURCE,
      'source-layer': 'transportation_name',
      minzoom: 13,
      filter: [
        'step',
        ['zoom'],
        classe('primary', 'trunk'),
        14,
        classe('primary', 'trunk', 'secondary', 'tertiary'),
        15,
        classe('primary', 'trunk', 'secondary', 'tertiary', 'minor', 'service'),
      ],
      layout: {
        'symbol-placement': 'line',
        'text-field': NOM,
        'text-font': NORMAL,
        'text-size': ['interpolate', ['linear'], ['zoom'], 13, 10, 18, 13],
      },
      paint: { 'text-color': c.texteSecondaire, ...halo },
    },
    {
      id: 'noms-eau',
      type: 'symbol',
      source: SOURCE,
      'source-layer': 'water_name',
      filter: ['match', ['geometry-type'], ['Point', 'MultiPoint'], true, false],
      layout: {
        'text-field': NOM,
        'text-font': ITALIQUE,
        'text-size': 12,
        'text-max-width': 6,
      },
      paint: { 'text-color': c.bleu, 'text-halo-color': c.ciel, 'text-halo-width': 1 },
    },
    // Repères : seulement de près, et sans arrêts de bus ni de tram, pour laisser la place aux marqueurs.
    {
      id: 'reperes',
      type: 'symbol',
      source: SOURCE,
      'source-layer': 'poi',
      minzoom: 14.5,
      filter: [
        'all',
        ['<=', ['get', 'rank'], 12],
        [
          'any',
          classe('attraction', 'museum', 'castle', 'park', 'place_of_worship', 'zoo'),
          ['match', ['get', 'subclass'], ['station', 'subway'], true, false],
        ],
      ],
      layout: {
        'text-field': NOM,
        'text-font': ITALIQUE,
        'text-size': 11,
        'text-max-width': 8,
        'symbol-sort-key': ['get', 'rank'],
      },
      paint: { 'text-color': c.texteSecondaire, ...halo },
    },
    localite('quartiers-noms', ['suburb', 'quarter', 'neighbourhood'], [12, 17], 11, NORMAL),
    localite('villages', ['village', 'hamlet', 'island'], [10, 17], 11.5, NORMAL),
    localite('bourgs', ['town'], [7, 15], 13, NORMAL),
    localite('villes', ['city'], [4, 14], 15, GRAS),
    localite('pays', ['country'], [0, 7], 13, GRAS),
  ],
};
