import { describe, expect, it } from 'vitest';

import {
  schemaCodePays,
  schemaDevise,
  schemaIdentifiant,
  schemaInstantUtc,
  schemaJour,
  schemaMontantCentimes,
} from './index';

describe('formats partagés', () => {
  it('devise : code ISO 4217 en majuscules', () => {
    expect(schemaDevise.safeParse('EUR').success).toBe(true);
    for (const v of ['eur', 'EU', 'EURO', '€'])
      expect(schemaDevise.safeParse(v).success).toBe(false);
  });

  it('pays : code ISO 3166-1 alpha-2 en majuscules', () => {
    expect(schemaCodePays.safeParse('JP').success).toBe(true);
    for (const v of ['jp', 'JPN', 'J']) expect(schemaCodePays.safeParse(v).success).toBe(false);
  });

  it('montant : centimes entiers seulement', () => {
    expect(schemaMontantCentimes.safeParse(1250).success).toBe(true);
    expect(schemaMontantCentimes.safeParse(12.5).success).toBe(false);
    expect(schemaMontantCentimes.safeParse('1250').success).toBe(false);
  });

  it('jour sans heure et instant en UTC', () => {
    expect(schemaJour.safeParse('2027-04-10').success).toBe(true);
    expect(schemaJour.safeParse('2027-04-10T00:00:00Z').success).toBe(false);
    expect(schemaInstantUtc.safeParse('2026-11-30T17:24:00Z').success).toBe(true);
    expect(schemaInstantUtc.safeParse('2026-11-30T18:24:00+01:00').success).toBe(false);
  });
});

describe('identifiant', () => {
  it('accepte un UUID, refuse le reste', () => {
    expect(schemaIdentifiant.safeParse('6f1c1f5e-3b7a-4c55-9d2e-0a8b7c6d5e4f').success).toBe(true);
    for (const v of ['', '123', '6f1c1f5e3b7a4c559d2e0a8b7c6d5e4f', "1' OR '1'='1"])
      expect(schemaIdentifiant.safeParse(v).success).toBe(false);
  });
});
