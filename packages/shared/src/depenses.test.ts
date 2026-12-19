import { describe, expect, it } from 'vitest';

import {
  centimesDepuisSaisie,
  formaterMontant,
  MONTANT_MAX_CENTIMES,
  partsEgales,
  schemaCreationDepense,
} from './depenses';

const A = '00000000-0000-4000-8000-000000000001';
const B = '00000000-0000-4000-8000-000000000002';
const VALIDE = { titre: 'Courses', montantCentimes: 1250, payeurId: A, participantIds: [A, B] };

describe('centimesDepuisSaisie', () => {
  it('convertit en centimes entiers, virgule ou point', () => {
    expect(centimesDepuisSaisie('12')).toBe(1200);
    expect(centimesDepuisSaisie('12,5')).toBe(1250);
    expect(centimesDepuisSaisie(' 12.05 ')).toBe(1205);
    expect(centimesDepuisSaisie('1 234,99')).toBe(123499);
    expect(centimesDepuisSaisie('0,10')).toBe(10);
  });

  it('refuse plus de 2 décimales, un signe ou du texte', () => {
    for (const saisie of ['12,345', '-5', '', 'abc', '1e3', ',5', '12,']) {
      expect(centimesDepuisSaisie(saisie)).toBeNull();
    }
  });
});

describe('partsEgales', () => {
  it('répartit à parts égales, les centimes en trop aux premiers', () => {
    expect(partsEgales(1000, 3)).toEqual([334, 333, 333]);
    expect(partsEgales(1001, 3)).toEqual([334, 334, 333]);
    expect(partsEgales(900, 3)).toEqual([300, 300, 300]);
    expect(partsEgales(1, 2)).toEqual([1, 0]);
  });

  it('garde toujours la somme égale au montant', () => {
    for (const [montant, n] of [
      [MONTANT_MAX_CENTIMES, 7],
      [12345, 11],
      [5, 9],
    ] as const) {
      expect(partsEgales(montant, n).reduce((a, b) => a + b, 0)).toBe(montant);
    }
  });
});

describe('formaterMontant', () => {
  it('affiche le montant dans la devise, à la française', () => {
    expect(formaterMontant(1250, 'EUR').replace(/\s/g, ' ')).toBe('12,50 €');
  });
});

describe('schemaCreationDepense', () => {
  it('accepte une dépense valide, nettoie le titre, date facultative', () => {
    expect(schemaCreationDepense.parse({ ...VALIDE, titre: ' Courses ' })).toEqual(VALIDE);
    expect(schemaCreationDepense.safeParse({ ...VALIDE, date: '2027-05-01' }).success).toBe(true);
  });

  it('exige un montant strictement positif, entier, borné', () => {
    for (const montantCentimes of [0, -100, 12.5, MONTANT_MAX_CENTIMES + 1, '1250']) {
      expect(schemaCreationDepense.safeParse({ ...VALIDE, montantCentimes }).success).toBe(false);
    }
  });

  it('exige titre, payeur et au moins un participant, sans doublon', () => {
    const invalides = [
      { ...VALIDE, titre: '  ' },
      { ...VALIDE, payeurId: undefined },
      { ...VALIDE, payeurId: 'moi' },
      { ...VALIDE, participantIds: [] },
      { ...VALIDE, participantIds: [A, A] },
      { ...VALIDE, date: '01/05/2027' },
      { ...VALIDE, date: '0000-01-01' },
      { ...VALIDE, date: '2101-01-01' },
      { ...VALIDE, devise: 'USD' },
    ];
    for (const corps of invalides) {
      expect(schemaCreationDepense.safeParse(corps).success).toBe(false);
    }
  });
});
