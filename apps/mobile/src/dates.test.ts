import { describe, expect, it } from '@jest/globals';

import { dateAjoutAffichee, horodatageAffiche } from './dates';

describe('horodatageAffiche', () => {
  // Instants construits en heure locale : le test ne dépend pas du fuseau de la machine.
  const maintenant = new Date(2026, 11, 19, 21, 0);

  it('affiche seulement l’heure le jour même', () => {
    expect(horodatageAffiche(new Date(2026, 11, 19, 8, 5).toISOString(), maintenant)).toBe('08:05');
  });

  it('ajoute le jour et le mois un autre jour de l’année', () => {
    expect(horodatageAffiche(new Date(2026, 3, 13, 18, 2).toISOString(), maintenant)).toMatch(
      /^13 \S+ 18:02$/,
    );
  });

  it('ajoute l’année une autre année', () => {
    expect(horodatageAffiche(new Date(2025, 3, 13, 18, 2).toISOString(), maintenant)).toMatch(
      /^13 \S+ 2025 18:02$/,
    );
  });
});

describe('dateAjoutAffichee', () => {
  const maintenant = new Date(2026, 11, 19, 21, 0);

  it('dit « aujourd’hui » le jour même et le jour sinon, avec l’heure', () => {
    expect(dateAjoutAffichee(new Date(2026, 11, 19, 8, 5).toISOString(), maintenant)).toBe(
      'Ajoutée aujourd’hui à 08:05',
    );
    expect(dateAjoutAffichee(new Date(2026, 3, 13, 18, 2).toISOString(), maintenant)).toMatch(
      /^Ajoutée le 13 \S+ à 18:02$/,
    );
    expect(dateAjoutAffichee(new Date(2025, 3, 13, 18, 2).toISOString(), maintenant)).toMatch(
      /^Ajoutée le 13 \S+ 2025 à 18:02$/,
    );
  });

  it('ne dit pas « aujourd’hui » la veille à 23:59', () => {
    expect(dateAjoutAffichee(new Date(2026, 11, 18, 23, 59).toISOString(), maintenant)).toMatch(
      /^Ajoutée le 18 \S+ à 23:59$/,
    );
  });
});
