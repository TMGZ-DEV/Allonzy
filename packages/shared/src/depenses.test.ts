import { describe, expect, it } from 'vitest';

import {
  calculerSoldes,
  calculerVirements,
  centimesDepuisSaisie,
  formaterMontant,
  formaterSolde,
  MONTANT_MAX_CENTIMES,
  partsEgales,
  schemaCreationDepense,
  schemaRemboursement,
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

describe('calculerSoldes', () => {
  const C = '00000000-0000-4000-8000-000000000003';
  /** Dépense à parts égales, centimes en trop dans l'ordre donné (celui d'arrivée). */
  const depense = (payeurId: string, montantCentimes: number, ids: string[]) => ({
    payeurId,
    montantCentimes,
    parts: partsEgales(montantCentimes, ids.length).map((partCentimes, i) => ({
      utilisateurId: ids[i] ?? '',
      partCentimes,
    })),
  });

  it('10 € payés par A pour trois : A reçoit 6,66 €, B et C doivent 3,33 €', () => {
    const soldes = calculerSoldes([A, B, C], [depense(A, 1000, [A, B, C])]);
    expect(Object.fromEntries(soldes)).toEqual({ [A]: 666, [B]: -333, [C]: -333 });
  });

  it('cumule toutes les dépenses, payeur non participant compris', () => {
    const soldes = calculerSoldes(
      [A, B, C],
      [depense(A, 1000, [A, B, C]), depense(B, 3000, [A, C]), depense(C, 1, [A, B])],
    );
    expect(Object.fromEntries(soldes)).toEqual({ [A]: -835, [B]: 2667, [C]: -1832 });
  });

  it('donne un solde nul à qui n’a aucune dépense', () => {
    expect(Object.fromEntries(calculerSoldes([A, B], []))).toEqual({ [A]: 0, [B]: 0 });
  });

  it('garde la somme des soldes à zéro, au centime près', () => {
    const ids = [A, B, C];
    const depenses = Array.from({ length: 200 }, (_, i) =>
      depense(ids[i % 3] ?? A, 1 + ((i * 7919) % 99_999), ids.slice(0, 1 + (i % 3))),
    );
    const total = [...calculerSoldes(ids, depenses).values()].reduce((a, b) => a + b, 0);
    expect(total).toBe(0);
  });
});

describe('formaterSolde', () => {
  it('écrit toujours le signe, sauf pour zéro', () => {
    const espaces = (texte: string) => texte.replace(/\s/g, ' ');
    expect(espaces(formaterSolde(4250, 'EUR'))).toBe('+42,50 €');
    expect(espaces(formaterSolde(-21700, 'EUR'))).toMatch(/^[-−]217,00 €$/);
    expect(espaces(formaterSolde(0, 'EUR'))).toBe('0,00 €');
  });
});

describe('calculerVirements', () => {
  const solde = (id: string, soldeCentimes: number) => ({ id, soldeCentimes });
  const lignes = (soldes: { id: string; soldeCentimes: number }[]) =>
    calculerVirements(soldes).map((v) => `${v.de.id}→${v.a.id}:${String(v.montantCentimes)}`);

  /** Solde de chacun reconstitué depuis les virements : reçu moins versé. */
  const equilibre = (soldes: { id: string; soldeCentimes: number }[]) => {
    const net = new Map(soldes.map((s) => [s.id, 0]));
    for (const v of calculerVirements(soldes)) {
      net.set(v.a.id, (net.get(v.a.id) ?? 0) + v.montantCentimes);
      net.set(v.de.id, (net.get(v.de.id) ?? 0) - v.montantCentimes);
    }
    return soldes.every((s) => net.get(s.id) === s.soldeCentimes);
  };

  it('rembourse le plus gros créancier par le plus gros débiteur', () => {
    expect(lignes([solde('A', 666), solde('B', -333), solde('C', -333)])).toEqual([
      'B→A:333',
      'C→A:333',
    ]);
    expect(
      lignes([solde('A', -5000), solde('B', 1000), solde('C', 6000), solde('D', -2000)]),
    ).toEqual(['A→C:5000', 'D→B:1000', 'D→C:1000']);
  });

  it('ne propose aucun virement quand les comptes sont soldés', () => {
    expect(lignes([])).toEqual([]);
    expect(lignes([solde('A', 0), solde('B', 0)])).toEqual([]);
  });

  it('ignore les soldes nuls et départage les égalités dans l’ordre donné', () => {
    expect(
      lignes([solde('A', 0), solde('B', -500), solde('C', 500), solde('D', -500), solde('E', 500)]),
    ).toEqual(['B→C:500', 'D→E:500']);
  });

  it('équilibre exactement les soldes, en au plus n − 1 virements', () => {
    // Soldes pseudo-aléatoires dont la somme vaut zéro, le dernier compensant les autres.
    for (let essai = 0; essai < 50; essai++) {
      const n = 2 + (essai % 9);
      const soldes = Array.from({ length: n - 1 }, (_, i) =>
        solde(`P${String(i)}`, (((essai + 1) * (i + 3) * 7919) % 20_001) - 10_000),
      );
      soldes.push(solde('Z', -soldes.reduce((t, s) => t + s.soldeCentimes, 0)));
      expect(equilibre(soldes)).toBe(true);
      const nonNuls = soldes.filter((s) => s.soldeCentimes !== 0).length;
      expect(calculerVirements(soldes).length).toBeLessThanOrEqual(Math.max(0, nonNuls - 1));
      expect(calculerVirements(soldes).every((v) => v.montantCentimes > 0)).toBe(true);
    }
  });
});

describe('schemaRemboursement', () => {
  it('accepte un transfert entre deux personnes, en centimes', () => {
    expect(schemaRemboursement.parse({ deId: A, aId: B, montantCentimes: 1250 })).toEqual({
      deId: A,
      aId: B,
      montantCentimes: 1250,
    });
  });

  it('refuse un remboursement à soi-même, un montant nul, décimal ou un champ en trop', () => {
    expect(schemaRemboursement.safeParse({ deId: A, aId: A, montantCentimes: 100 }).success).toBe(
      false,
    );
    for (const montantCentimes of [0, -5, 12.5, MONTANT_MAX_CENTIMES + 1]) {
      expect(schemaRemboursement.safeParse({ deId: A, aId: B, montantCentimes }).success).toBe(
        false,
      );
    }
    expect(
      schemaRemboursement.safeParse({ deId: A, aId: B, montantCentimes: 100, devise: 'USD' })
        .success,
    ).toBe(false);
  });
});
