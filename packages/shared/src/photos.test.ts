import { describe, expect, it } from 'vitest';

import { PHOTOS_TELECHARGEMENT_MAX, schemaDemandeTelechargement } from './photos';

const A = '0b0f6a52-6a4e-4f3a-9b1e-3f6e0d6d1a01';
const B = '0b0f6a52-6a4e-4f3a-9b1e-3f6e0d6d1a02';

describe('schemaDemandeTelechargement', () => {
  it('découpe la liste des identifiants', () => {
    expect(schemaDemandeTelechargement.parse({ ids: A }).ids).toEqual([A]);
    expect(schemaDemandeTelechargement.parse({ ids: `${A},${B}` }).ids).toEqual([A, B]);
  });

  it('refuse une liste vide, un identifiant invalide ou en double', () => {
    expect(schemaDemandeTelechargement.safeParse({ ids: '' }).success).toBe(false);
    expect(schemaDemandeTelechargement.safeParse({ ids: `${A},x` }).success).toBe(false);
    expect(schemaDemandeTelechargement.safeParse({ ids: `${A},${A.toUpperCase()}` }).success).toBe(
      false,
    );
  });

  it(`refuse plus de ${String(PHOTOS_TELECHARGEMENT_MAX)} photos`, () => {
    const ids = Array.from(
      { length: PHOTOS_TELECHARGEMENT_MAX + 1 },
      (_, i) => `0b0f6a52-6a4e-4f3a-9b1e-${String(i).padStart(12, '0')}`,
    );
    expect(schemaDemandeTelechargement.safeParse({ ids: ids.join(',') }).success).toBe(false);
    expect(schemaDemandeTelechargement.safeParse({ ids: ids.slice(1).join(',') }).success).toBe(
      true,
    );
  });
});
