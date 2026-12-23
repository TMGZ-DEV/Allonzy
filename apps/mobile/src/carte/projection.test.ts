// Projection de la carte (T10.1) : fonctions pures.
import { describe, expect, it } from '@jest/globals';

import { cadrer, COTE_TUILE, versCoordonnees, versPixel, ZOOM_LIEU_SEUL } from './projection';

const KYOTO = { latitude: 35.0116, longitude: 135.7681 };
const OSAKA = { latitude: 34.6937, longitude: 135.5023 };

describe('projection de la carte', () => {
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
      const p = versPixel(lieu, zoom);
      const milieu = versPixel(centre, zoom);
      expect(Math.abs(p.x - milieu.x)).toBeLessThanOrEqual(360 / 2 - 28);
      expect(Math.abs(p.y - milieu.y)).toBeLessThanOrEqual(320 / 2 - 28);
    }
    // Un zoom de plus ferait sortir un des deux lieux.
    const plus = cadrer([KYOTO, OSAKA], 720, 640, 56).zoom;
    expect(plus).toBe(zoom + 1);
  });
});
