// Projection des tuiles OpenStreetMap (T10.1) : fonctions pures.
import { describe, expect, it } from '@jest/globals';

import {
  cadrer,
  COTE_TUILE,
  positionDansVue,
  tuilesVisibles,
  versCoordonnees,
  versPixel,
  ZOOM_LIEU_SEUL,
} from './projection';

const KYOTO = { latitude: 35.0116, longitude: 135.7681 };
const OSAKA = { latitude: 34.6937, longitude: 135.5023 };

describe('projection des tuiles', () => {
  it('place un point de l’autre côté du 180e méridien dans la copie du monde affichée', () => {
    const centre = versPixel({ latitude: -17, longitude: 179.9 }, 8);
    const p = positionDansVue({ latitude: -17, longitude: -179.9 }, centre, 8, 320, 320);
    expect(p.x).toBeGreaterThan(160);
    expect(p.x).toBeLessThan(320);
  });

  it('retrouve la position d’un pixel, même après un tour du monde ou hors de la carte', () => {
    for (const point of [KYOTO, { latitude: -33.8568, longitude: -151.2153 }]) {
      const { x, y } = versPixel(point, 16);
      for (const tours of [-1, 0, 1]) {
        const lue = versCoordonnees({ x: x + tours * COTE_TUILE * 2 ** 16, y }, 16);
        expect(lue.latitude).toBeCloseTo(point.latitude, 5);
        expect(lue.longitude).toBeCloseTo(point.longitude, 5);
      }
    }
    expect(versCoordonnees({ x: 0, y: -500 }, 2).latitude).toBeCloseTo(85.0511, 3);
  });

  it('place le point (0, 0) au centre du monde et suit les tuiles d’OpenStreetMap', () => {
    expect(versPixel({ latitude: 0, longitude: 0 }, 0)).toEqual({ x: 128, y: 128 });
    // Kyoto au zoom 10 : tuile x 898, y 405 chez OpenStreetMap.
    const p = versPixel(KYOTO, 10);
    expect(Math.floor(p.x / COTE_TUILE)).toBe(898);
    expect(Math.floor(p.y / COTE_TUILE)).toBe(405);
  });

  it('cadre un lieu seul sur son quartier et plusieurs lieux avec une marge', () => {
    expect(cadrer([KYOTO], 360, 320, 28)).toEqual({ centre: KYOTO, zoom: ZOOM_LIEU_SEUL });
    const { centre, zoom } = cadrer([KYOTO, OSAKA], 360, 320, 28);
    for (const lieu of [KYOTO, OSAKA]) {
      const p = positionDansVue(lieu, versPixel(centre, zoom), zoom, 360, 320);
      expect(p.x).toBeGreaterThanOrEqual(28);
      expect(p.x).toBeLessThanOrEqual(360 - 28);
      expect(p.y).toBeGreaterThanOrEqual(28);
      expect(p.y).toBeLessThanOrEqual(320 - 28);
    }
    // Un zoom de plus ferait sortir un des deux lieux.
    const plus = cadrer([KYOTO, OSAKA], 720, 640, 56).zoom;
    expect(plus).toBe(zoom + 1);
  });

  it('couvre la vue de tuiles, ramène x dans le monde et ne dépasse pas les pôles', () => {
    const tuiles = tuilesVisibles({ x: 128, y: 128 }, 1, 600, 600);
    expect(tuiles.every((t) => t.y >= 0 && t.y <= 1)).toBe(true);
    expect(tuiles.every((t) => t.x >= 0 && t.x <= 1)).toBe(true);
    // Vue de 600 px au zoom 1 (monde de 512 px) : le monde se répète d'est en ouest.
    expect(new Set(tuiles.map((t) => t.gauche)).size).toBe(3);
    const premiere = tuilesVisibles({ x: 1000, y: 1000 }, 5, 256, 256)[0];
    expect(premiere).toMatchObject({ z: 5, x: 3, y: 3, gauche: -(1000 - 128 - 768), haut: -104 });
  });

  it('garde la même colonne à une tuile pendant un glissement', () => {
    const avant = tuilesVisibles({ x: 1000, y: 1000 }, 5, 256, 256);
    const apres = tuilesVisibles({ x: 1010, y: 1003 }, 5, 256, 256);
    expect(apres.map((t) => [t.colonne, t.y])).toEqual(avant.map((t) => [t.colonne, t.y]));
  });
});
