import { describe, expect, it } from 'vitest';

import { comparerVersions, schemaVersionApp } from './index';

describe('version de l’app', () => {
  it('accepte majeure.mineure.correctif seulement', () => {
    for (const v of ['0.1.0', '1.0.0', '12.34.56'])
      expect(schemaVersionApp.safeParse(v).success).toBe(true);
    for (const v of [
      '1.0',
      'v1.0.0',
      '1.0.0-beta',
      '01.0.0',
      '1.0.0.0',
      '',
      ' 1.0.0',
      '1234567.0.0',
    ])
      expect(schemaVersionApp.safeParse(v).success).toBe(false);
  });

  it('compare numériquement, pas comme du texte', () => {
    expect(comparerVersions('0.9.0', '0.10.0')).toBeLessThan(0);
    expect(comparerVersions('1.2.3', '1.2.3')).toBe(0);
    expect(comparerVersions('2.0.0', '1.99.99')).toBeGreaterThan(0);
    expect(comparerVersions('1.0.1', '1.0.0')).toBeGreaterThan(0);
  });
});
