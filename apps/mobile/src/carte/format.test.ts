import { describe, expect, it } from '@jest/globals';

import { formaterDistance, formaterDuree } from './format';

describe('formaterDistance', () => {
  it('affiche les mètres, puis les kilomètres avec une décimale sous 100 km', () => {
    expect(formaterDistance(847)).toBe('850 m');
    expect(formaterDistance(12_345)).toBe('12,3 km');
    expect(formaterDistance(245_600)).toBe('246 km');
    // L'unité est choisie après l'arrondi.
    expect(formaterDistance(996)).toBe('1,0 km');
    expect(formaterDistance(99_960)).toBe('100 km');
  });
});

describe('formaterDuree', () => {
  it('affiche les minutes, puis les heures', () => {
    expect(formaterDuree(20)).toBe('1 min');
    expect(formaterDuree(25 * 60)).toBe('25 min');
    expect(formaterDuree(2 * 3600 + 5 * 60)).toBe('2 h 05');
  });
});
