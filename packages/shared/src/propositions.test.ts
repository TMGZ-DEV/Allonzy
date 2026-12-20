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
      data: { titre: 'Randonnée', description: null, lieu: null },
    });
    expect(lire({}).success).toBe(false);
    expect(lire({ titre: '   ' }).success).toBe(false);
  });

  it('garde la description et le lieu, et change un texte vide en null', () => {
    expect(lire({ titre: 'Onsen', description: ' Bain chaud ', lieu: 'Hakone' }).data).toEqual({
      titre: 'Onsen',
      description: 'Bain chaud',
      lieu: 'Hakone',
    });
    expect(lire({ titre: 'Onsen', description: '  ', lieu: null }).data).toEqual({
      titre: 'Onsen',
      description: null,
      lieu: null,
    });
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
