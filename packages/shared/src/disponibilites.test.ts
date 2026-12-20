import { describe, expect, it } from 'vitest';

import { schemaAjoutDisponibilite } from './disponibilites';

const lire = (corps: unknown) => schemaAjoutDisponibilite.safeParse(corps);

describe('schemaAjoutDisponibilite', () => {
  it('accepte un seul jour ou une plage de jours', () => {
    expect(lire({ debut: '2027-04-03', fin: '2027-04-03' }).success).toBe(true);
    expect(lire({ debut: '2027-04-03', fin: '2027-04-10' }).success).toBe(true);
  });

  it('refuse une fin antérieure au début, sur le champ fin', () => {
    const resultat = lire({ debut: '2027-04-10', fin: '2027-04-03' });
    expect(resultat.success).toBe(false);
    expect(resultat.error?.issues[0]?.path).toEqual(['fin']);
  });

  it('refuse une heure, un jour impossible ou hors bornes, un champ manquant ou inconnu', () => {
    expect(lire({ debut: '2027-04-03T10:00:00Z', fin: '2027-04-03' }).success).toBe(false);
    expect(lire({ debut: '2027-02-30', fin: '2027-03-01' }).success).toBe(false);
    expect(lire({ debut: '0000-01-01', fin: '2027-03-01' }).success).toBe(false);
    expect(lire({ debut: '2027-03-01', fin: '2101-01-01' }).success).toBe(false);
    expect(lire({ debut: '2027-03-01' }).success).toBe(false);
    expect(lire({ debut: '2027-03-01', fin: '2027-03-01', utilisateurId: 'x' }).success).toBe(
      false,
    );
  });
});
