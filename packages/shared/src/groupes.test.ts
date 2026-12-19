import { describe, expect, it } from 'vitest';

import { classerGroupes, DEVISES, type Groupe, nomPays, schemaCreationGroupe } from './groupes';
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

describe('classerGroupes', () => {
  const g = (id: string, dateDebut: string, dateFin: string): Groupe => ({
    id,
    nom: id,
    paysCode: 'FR',
    ville: null,
    dateDebut,
    dateFin,
    devise: 'EUR',
    role: 'MEMBRE',
  });

  it('met les voyages à venir et en cours en haut, les terminés en bas', () => {
    const { aVenirEtEnCours, termines } = classerGroupes(
      [
        g('ancien', '2026-01-01', '2026-01-05'),
        g('loin', '2027-08-01', '2027-08-10'),
        g('en-cours', '2026-12-15', '2026-12-25'),
        g('recent', '2026-11-01', '2026-11-10'),
        g('proche', '2027-01-15', '2027-01-17'),
      ],
      '2026-12-19',
    );
    expect(aVenirEtEnCours.map((x) => x.id)).toEqual(['en-cours', 'proche', 'loin']);
    expect(termines.map((x) => x.id)).toEqual(['recent', 'ancien']);
  });

  it('garde en cours un voyage jusqu’à la fin de son dernier jour', () => {
    const groupes = [g('fini-aujourdhui', '2026-12-10', '2026-12-19')];
    expect(classerGroupes(groupes, '2026-12-19').aVenirEtEnCours).toHaveLength(1);
    expect(classerGroupes(groupes, '2026-12-20').termines).toHaveLength(1);
  });

  it('accepte une liste vide', () => {
    expect(classerGroupes([], '2026-12-19')).toEqual({ aVenirEtEnCours: [], termines: [] });
  });
});
