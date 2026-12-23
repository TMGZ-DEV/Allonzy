import { describe, expect, it } from '@jest/globals';

import { lienGoogleMaps, lienWaze } from './liens';

describe('liens vers Google Maps et Waze', () => {
  it('ouvrent le point exact quand il a été choisi sur la carte', () => {
    const l = {
      lieu: 'Onsen',
      position: { latitude: 35.2, longitude: -0.0000001 },
      paysCode: 'JP',
    };
    expect(lienGoogleMaps(l)).toBe(
      'https://www.google.com/maps/search/?api=1&query=35.200000%2C-0.000000',
    );
    expect(lienWaze(l)).toBe('https://waze.com/ul?ll=35.200000%2C-0.000000&navigate=yes');
  });

  it('cherchent sinon le texte du lieu dans le pays du voyage', () => {
    const l = { lieu: 'Café & thé #1', position: null, paysCode: 'JP' };
    const texte = 'Caf%C3%A9%20%26%20th%C3%A9%20%231%2C%20Japon';
    expect(lienGoogleMaps(l)).toBe(`https://www.google.com/maps/search/?api=1&query=${texte}`);
    expect(lienWaze(l)).toBe(`https://waze.com/ul?q=${texte}`);
    expect(lienWaze({ lieu: 'Ueno', position: null })).toBe('https://waze.com/ul?q=Ueno');
  });
});
