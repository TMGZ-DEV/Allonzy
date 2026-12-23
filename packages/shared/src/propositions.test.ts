import { describe, expect, it } from 'vitest';

import {
  DESCRIPTION_PROPOSITION_MAX,
  LIEU_PROPOSITION_MAX,
  schemaCreationProposition,
  TITRE_PROPOSITION_MAX,
} from './propositions';

const lire = (corps: unknown) => schemaCreationProposition.safeParse(corps);

describe('schemaCreationProposition', () => {
  it('exige un titre et rend la description et le lieu facultatifs', () => {
    expect(lire({ titre: '  Randonnée  ' })).toEqual({
      success: true,
      data: { titre: 'Randonnée', description: null, lieu: null, position: null },
    });
    expect(lire({}).success).toBe(false);
    expect(lire({ titre: '   ' }).success).toBe(false);
  });

  it('garde la description et le lieu, et change un texte vide en null', () => {
    expect(lire({ titre: 'Onsen', description: ' Bain chaud ', lieu: 'Hakone' }).data).toEqual({
      titre: 'Onsen',
      description: 'Bain chaud',
      lieu: 'Hakone',
      position: null,
    });
    expect(lire({ titre: 'Onsen', description: '  ', lieu: null }).data).toEqual({
      titre: 'Onsen',
      description: null,
      lieu: null,
      position: null,
    });
  });

  it('garde le point choisi sur la carte, et le refuse hors du monde ou sans lieu', () => {
    const position = { latitude: 35.2324, longitude: 139.1069 };
    expect(lire({ titre: 'Onsen', lieu: 'Hakone', position }).data).toMatchObject({ position });
    expect(lire({ titre: 'Onsen', lieu: ' ', position }).error?.issues[0]?.path).toEqual(['lieu']);
    for (const fausse of [
      { ...position, latitude: 90.1 },
      { ...position, longitude: -180.1 },
      { ...position, latitude: Number.NaN },
      { ...position, latitude: '35' },
      { latitude: 35 },
      { ...position, altitude: 3 },
    ]) {
      expect(lire({ titre: 'Onsen', lieu: 'Hakone', position: fausse }).success).toBe(false);
    }
  });

  it('refuse les textes trop longs, le caractère nul et les champs en trop', () => {
    expect(lire({ titre: 'a'.repeat(TITRE_PROPOSITION_MAX + 1) }).success).toBe(false);
    expect(
      lire({ titre: 'a', description: 'a'.repeat(DESCRIPTION_PROPOSITION_MAX + 1) }).success,
    ).toBe(false);
    expect(lire({ titre: 'a', lieu: 'a'.repeat(LIEU_PROPOSITION_MAX + 1) }).success).toBe(false);
    expect(lire({ titre: 'a\u0000b' }).success).toBe(false);
    expect(lire({ titre: 'a', auteurId: '00000000-0000-4000-8000-000000000000' }).success).toBe(
      false,
    );
    expect(lire({ titre: 'a', lieu: 42 }).success).toBe(false);
  });
});
