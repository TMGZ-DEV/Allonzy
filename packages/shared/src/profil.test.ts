import { describe, expect, it } from 'vitest';

import { clePseudo, PSEUDO_ANCIEN_MEMBRE, schemaCreationProfil, schemaPseudo } from './profil';

const valide = (pseudo: string) => schemaPseudo.safeParse(pseudo).success;

describe('schéma du profil', () => {
  it('accepte un pseudo de 3 à 30 lettres, chiffres, « - » et « _ »', () => {
    expect(valide('Zoé_42')).toBe(true);
    expect(valide('ana-b')).toBe(true);
    expect(valide('abc')).toBe(true);
    expect(valide('a'.repeat(30))).toBe(true);
  });

  it('refuse un pseudo trop court, trop long ou avec d’autres caractères', () => {
    expect(valide('ab')).toBe(false);
    expect(valide('a'.repeat(31))).toBe(false);
    expect(valide('ana b')).toBe(false);
    expect(valide('ana.b')).toBe(false);
    expect(valide('ana@b')).toBe(false);
    expect(valide('Ωmega')).toBe(false);
    expect(valide('')).toBe(false);
  });

  it('refuse le pseudo des comptes supprimés', () => {
    expect(valide(PSEUDO_ANCIEN_MEMBRE)).toBe(false);
  });

  it('retire les espaces autour et compose les accents', () => {
    expect(schemaPseudo.parse('  Zoé  ')).toBe('Zoé');
  });

  it('rend le pseudo insensible à la casse par sa clé', () => {
    expect(clePseudo('ZoÉ_Ab')).toBe(clePseudo('zoé_aB'));
  });

  it('rend prénom et bio facultatifs, vides devenant null', () => {
    expect(schemaCreationProfil.parse({ pseudo: 'ana' })).toEqual({
      pseudo: 'ana',
      prenom: null,
      bio: null,
    });
    expect(schemaCreationProfil.parse({ pseudo: 'ana', prenom: '  ', bio: ' Hello ' })).toEqual({
      pseudo: 'ana',
      prenom: null,
      bio: 'Hello',
    });
  });

  it('limite le prénom à 50 caractères et la bio à 160', () => {
    expect(schemaCreationProfil.safeParse({ pseudo: 'ana', prenom: 'a'.repeat(51) }).success).toBe(
      false,
    );
    expect(schemaCreationProfil.safeParse({ pseudo: 'ana', bio: 'a'.repeat(161) }).success).toBe(
      false,
    );
    expect(
      schemaCreationProfil.safeParse({
        pseudo: 'ana',
        prenom: 'a'.repeat(50),
        bio: 'b'.repeat(160),
      }).success,
    ).toBe(true);
  });

  it('refuse les champs inattendus (pas d’affectation de masse)', () => {
    expect(schemaCreationProfil.safeParse({ pseudo: 'ana', email: 'x@y.fr' }).success).toBe(false);
  });
});
