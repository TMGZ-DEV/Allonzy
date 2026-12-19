import { describe, expect, it } from 'vitest';

import { DEVISES, nomPays, schemaCreationGroupe } from './groupes';
import { PAYS } from './pays';

const VALIDE = { nom: 'Lisbonne', paysCode: 'PT', dateDebut: '2027-05-01', dateFin: '2027-05-03' };

describe('schemaCreationGroupe', () => {
  it('nettoie le nom et la ville, et pose l’euro par défaut', () => {
    expect(schemaCreationGroupe.parse({ ...VALIDE, nom: ' Lisbonne ', ville: '' })).toEqual({
      ...VALIDE,
      ville: null,
      devise: 'EUR',
    });
  });

  it('accepte une fin le même jour que le début, refuse une fin avant', () => {
    expect(schemaCreationGroupe.safeParse({ ...VALIDE, dateFin: '2027-05-01' }).success).toBe(true);
    const res = schemaCreationGroupe.safeParse({ ...VALIDE, dateFin: '2027-04-30' });
    expect(res.error?.issues[0]?.path).toEqual(['dateFin']);
  });

  it('n’accepte que les pays et devises des listes', () => {
    expect(schemaCreationGroupe.safeParse({ ...VALIDE, paysCode: 'EU' }).success).toBe(false);
    expect(schemaCreationGroupe.safeParse({ ...VALIDE, devise: 'JPY' }).success).toBe(false);
  });
});

describe('listes', () => {
  it('compte les 249 codes ISO 3166-1, sans doublon', () => {
    expect(new Set(PAYS.map((p) => p.code)).size).toBe(249);
  });

  it('donne le nom français d’un pays', () => {
    expect(nomPays('JP')).toBe('Japon');
    expect(nomPays('ZZ')).toBe('ZZ');
  });

  it('propose l’euro en premier', () => {
    expect(DEVISES[0]).toBe('EUR');
  });
});
