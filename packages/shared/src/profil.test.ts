import { describe, expect, it } from 'vitest';

import {
  CENTRES_INTERET,
  centresConnus,
  clePseudo,
  PSEUDO_ANCIEN_MEMBRE,
  schemaCentresInteret,
  schemaCreationProfil,
  schemaPseudo,
} from './profil';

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

describe('centres d’intérêts', () => {
  it('propose une liste fixe de clés uniques', () => {
    const cles = CENTRES_INTERET.map(({ cle }) => cle);
    expect(new Set(cles).size).toBe(cles.length);
  });

  it('écarte à la lecture une clé qui n’est plus dans la liste', () => {
    expect(centresConnus(['sport', 'ancienne', 'culture'])).toEqual(['culture', 'sport']);
  });

  it('retire les doublons et rétablit l’ordre de la liste', () => {
    expect(schemaCentresInteret.parse({ centresInteret: ['sport', 'culture', 'sport'] })).toEqual({
      centresInteret: ['culture', 'sport'],
    });
    expect(schemaCentresInteret.parse({ centresInteret: [] })).toEqual({ centresInteret: [] });
  });

  it('refuse une clé inconnue, un champ en trop ou une liste démesurée', () => {
    const valide = (corps: unknown) => schemaCentresInteret.safeParse(corps).success;
    expect(valide({ centresInteret: ['inconnu'] })).toBe(false);
    expect(valide({ centresInteret: ['culture'], bio: 'x' })).toBe(false);
    expect(valide({ centresInteret: Array.from({ length: 25 }, () => 'culture') })).toBe(false);
    expect(valide({})).toBe(false);
  });
});
