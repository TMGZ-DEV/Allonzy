import { describe, expect, it } from 'vitest';

import { schemaCreationActivite, schemaHeure, TITRE_ACTIVITE_MAX } from './calendrier';

const lire = (corps: unknown) => schemaCreationActivite.safeParse(corps);
const base = { titre: 'Musée', date: '2027-04-03', heure: '14:30' };

describe('schemaCreationActivite', () => {
  it('exige le titre, le jour et l’heure ; lieu et description sont facultatifs', () => {
    expect(lire({ ...base, titre: '  Musée  ' })).toEqual({
      success: true,
      data: { ...base, lieu: null, position: null, description: null },
    });
    for (const champ of ['titre', 'date', 'heure'] as const) {
      const { [champ]: _retire, ...reste } = base;
      expect(lire(reste).success).toBe(false);
    }
    expect(lire({ ...base, titre: '   ' }).success).toBe(false);
  });

  it('garde le lieu et la description, et change un texte vide en null', () => {
    expect(lire({ ...base, lieu: ' Ueno ', description: '' }).data).toMatchObject({
      lieu: 'Ueno',
      description: null,
    });
  });

  it('refuse un jour mal formé ou impossible, un titre trop long et un champ inconnu', () => {
    expect(lire({ ...base, date: '03/04/2027' }).success).toBe(false);
    expect(lire({ ...base, date: '2027-02-30' }).success).toBe(false);
    expect(lire({ ...base, date: '0000-01-01' }).success).toBe(false);
    expect(lire({ ...base, date: '2101-01-01' }).success).toBe(false);
    expect(lire({ ...base, titre: 'x'.repeat(TITRE_ACTIVITE_MAX + 1) }).success).toBe(false);
    expect(lire({ ...base, auteurId: 'moi' }).success).toBe(false);
  });
});

describe('schemaHeure', () => {
  it('accepte HH:MM sur 24 heures et rien d’autre', () => {
    for (const ok of ['00:00', '09:05', '23:59'])
      expect(schemaHeure.safeParse(ok).success).toBe(true);
    for (const ko of ['9:05', '24:00', '12:60', '12h30', '12:30:00', ''])
      expect(schemaHeure.safeParse(ko).success).toBe(false);
  });
});
