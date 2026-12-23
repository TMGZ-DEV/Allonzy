import { describe, expect, it } from '@jest/globals';

import {
  horodatageAffiche,
  jourCalendrier,
  jourCourt,
  jourInstant,
  jourLong,
  moisAffiche,
  versHeure,
  versJour,
} from './dates';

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

describe('versJour', () => {
  it('lit les chiffres comme les mois en lettres, tels que l’app les affiche', () => {
    expect(versJour('1/4/2027')).toBe('2027-04-01');
    expect(versJour('14 avr. 2027')).toBe('2027-04-14');
    expect(versJour('1er Août 2027')).toBe('2027-08-01');
    for (const jour of ['2027-01-31', '2027-02-05', '2027-07-14', '2027-12-25']) {
      expect(versJour(jourLong(jour))).toBe(jour);
    }
  });

  it('refuse un mois inconnu ou ambigu', () => {
    for (const saisie of ['14 avr.', '14 jui 2027', '14 xyz 2027', '2027-04-14', '']) {
      expect(versJour(saisie)).toBeNull();
    }
  });
});

describe('jours affichés', () => {
  it('raccourcit le jour, garde le mois entier d’un voyage terminé', () => {
    expect(jourCourt('2027-04-14')).toBe('14 avr.');
    expect(moisAffiche('2026-08-03')).toBe('Août 2026');
    expect(jourInstant(new Date(2027, 3, 14, 23, 30).toISOString())).toBe('14 avr. 2027');
  });
});

describe('versHeure', () => {
  it('normalise les saisies courantes en HH:MM', () => {
    expect(versHeure('9:30')).toBe('09:30');
    expect(versHeure(' 09:30 ')).toBe('09:30');
    expect(versHeure('14h05')).toBe('14:05');
    expect(versHeure('0:00')).toBe('00:00');
  });

  it('refuse ce qui n’est pas une heure de la journée', () => {
    for (const saisie of ['', '24:00', '12:60', '9', '12:5', 'midi']) {
      expect(versHeure(saisie)).toBeNull();
    }
  });
});

describe('jourCalendrier', () => {
  it('affiche le jour de la semaine, le jour et le mois', () => {
    expect(jourCalendrier('2027-04-03')).toBe('sam. 3 avr.');
    expect(jourCalendrier('2026-12-20')).toBe('dim. 20 déc.');
  });
});
