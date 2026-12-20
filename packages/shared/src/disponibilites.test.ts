import { describe, expect, it } from 'vitest';

import {
  CRENEAUX_MAX,
  meilleursCreneaux,
  schemaAjoutDisponibilite,
  schemaDemandeCreneaux,
} from './disponibilites';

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

const dispo = (pseudo: string, debut: string, fin: string) => ({
  debut,
  fin,
  membre: { utilisateurId: `id-${pseudo}`, pseudo },
});
const resume = (creneaux: ReturnType<typeof meilleursCreneaux>) =>
  creneaux.map((c) => `${c.debut}/${c.fin} ${c.membres.map((m) => m.pseudo).join(',')}`);

describe('meilleursCreneaux', () => {
  it('classe par nombre de membres, puis par durée, avec les noms des membres', () => {
    const creneaux = meilleursCreneaux(
      [
        dispo('Alice', '2027-07-01', '2027-07-10'),
        dispo('Bruno', '2027-07-04', '2027-07-08'),
        dispo('Chloé', '2027-07-05', '2027-07-06'),
      ],
      2,
      '2027-01-01',
    );
    expect(resume(creneaux)).toEqual([
      '2027-07-05/2027-07-06 Alice,Bruno,Chloé',
      '2027-07-04/2027-07-08 Alice,Bruno',
      '2027-07-01/2027-07-10 Alice',
    ]);
    expect(creneaux[0]?.duree).toBe(2);
    expect(creneaux[0]?.membres[0]).toEqual({ utilisateurId: 'id-Alice', pseudo: 'Alice' });
  });

  it('écarte les créneaux plus courts que la durée minimale', () => {
    const dispos = [
      dispo('Alice', '2027-07-01', '2027-07-10'),
      dispo('Bruno', '2027-07-04', '2027-07-04'),
    ];
    expect(resume(meilleursCreneaux(dispos, 2, '2027-01-01'))).toEqual([
      '2027-07-01/2027-07-10 Alice',
    ]);
    expect(resume(meilleursCreneaux(dispos, 1, '2027-01-01'))[0]).toBe(
      '2027-07-04/2027-07-04 Alice,Bruno',
    );
    expect(meilleursCreneaux(dispos, 11, '2027-01-01')).toEqual([]);
  });

  it('trouve un créneau commun à des membres jamais seuls ensemble sur un segment', () => {
    // Jour 1 : Alice et Chloé ; jour 2 : Alice et Bruno ; jour 3 : Bruno et Chloé.
    const creneaux = meilleursCreneaux(
      [
        dispo('Alice', '2027-07-01', '2027-07-02'),
        dispo('Bruno', '2027-07-02', '2027-07-03'),
        dispo('Chloé', '2027-07-01', '2027-07-01'),
        dispo('Chloé', '2027-07-03', '2027-07-03'),
      ],
      2,
      '2027-01-01',
    );
    expect(resume(creneaux)).toEqual([
      '2027-07-01/2027-07-02 Alice',
      '2027-07-02/2027-07-03 Bruno',
    ]);
  });

  it('fusionne les plages qui se touchent ou se chevauchent, sans franchir un trou', () => {
    const creneaux = meilleursCreneaux(
      [
        dispo('Alice', '2027-07-01', '2027-07-03'),
        dispo('Alice', '2027-07-02', '2027-07-05'),
        dispo('Alice', '2027-07-06', '2027-07-06'),
        dispo('Alice', '2027-07-08', '2027-07-09'),
      ],
      2,
      '2027-01-01',
    );
    expect(resume(creneaux)).toEqual([
      '2027-07-01/2027-07-06 Alice',
      '2027-07-08/2027-07-09 Alice',
    ]);
  });

  it('ignore les jours passés et coupe un créneau en cours', () => {
    const creneaux = meilleursCreneaux(
      [dispo('Alice', '2027-06-01', '2027-06-30'), dispo('Bruno', '2027-05-01', '2027-05-10')],
      2,
      '2027-06-20',
    );
    expect(resume(creneaux)).toEqual(['2027-06-20/2027-06-30 Alice']);
  });

  it('départage à égalité par la date et renvoie au plus CRENEAUX_MAX créneaux', () => {
    const dispos = Array.from({ length: CRENEAUX_MAX + 3 }, (_, i) =>
      dispo(
        'Alice',
        `2027-08-${String(i * 2 + 1).padStart(2, '0')}`,
        `2027-08-${String(i * 2 + 1).padStart(2, '0')}`,
      ),
    );
    const creneaux = meilleursCreneaux(dispos, 1, '2027-01-01');
    expect(creneaux).toHaveLength(CRENEAUX_MAX);
    expect(creneaux[0]?.debut).toBe('2027-08-01');
    expect(creneaux[1]?.debut).toBe('2027-08-03');
  });

  it('ne renvoie rien sans disponibilité', () => {
    expect(meilleursCreneaux([], 2, '2027-01-01')).toEqual([]);
  });
});

/** Calcul naïf jour par jour : chaque intervalle de jours, gardé s'il est maximal pour ses membres. */
function creneauxNaifs(dispos: ReturnType<typeof dispo>[], dureeMin: number) {
  const numero = (jour: string) => Date.parse(`${jour}T00:00:00Z`) / 86_400_000;
  const libre = (pseudo: string, n: number) =>
    dispos.some((d) => d.membre.pseudo === pseudo && numero(d.debut) <= n && n <= numero(d.fin));
  const pseudos = [...new Set(dispos.map((d) => d.membre.pseudo))];
  const jours = dispos.flatMap((d) => [numero(d.debut), numero(d.fin)]);
  const [min, max] = [Math.min(...jours), Math.max(...jours)];
  const trouves: { debut: number; fin: number; membres: string[] }[] = [];
  for (let a = min; a <= max; a += 1) {
    for (let b = a; b <= max; b += 1) {
      const membres = pseudos.filter((p) =>
        Array.from({ length: b - a + 1 }, (_, k) => a + k).every((n) => libre(p, n)),
      );
      if (membres.length === 0 || b - a + 1 < dureeMin) continue;
      const garde = (n: number) => membres.every((p) => libre(p, n));
      if (!garde(a - 1) && !garde(b + 1)) trouves.push({ debut: a, fin: b, membres });
    }
  }
  const jour = (n: number) => new Date(n * 86_400_000).toISOString().slice(0, 10);
  return trouves
    .sort(
      (x, y) =>
        y.membres.length - x.membres.length ||
        y.fin - y.debut - (x.fin - x.debut) ||
        x.debut - y.debut,
    )
    .slice(0, CRENEAUX_MAX)
    .map(
      (c) =>
        `${jour(c.debut)}/${jour(c.fin)} ${[...c.membres].sort((p, q) => p.localeCompare(q, 'fr')).join(',')}`,
    );
}

describe('meilleursCreneaux, comparé au calcul naïf', () => {
  it('donne les mêmes créneaux sur des disponibilités tirées au hasard', () => {
    // Générateur pseudo-aléatoire à graine fixe : le test est reproductible.
    let graine = 42;
    const hasard = (n: number) => {
      graine = (graine * 1_103_515_245 + 12_345) % 2_147_483_648;
      return graine % n;
    };
    for (let essai = 0; essai < 200; essai += 1) {
      const dispos = Array.from({ length: 1 + hasard(8) }, () => {
        const debut = 1 + hasard(20);
        const jourDe = (n: number) => `2027-03-${String(n).padStart(2, '0')}`;
        return dispo(
          ['Alice', 'Bruno', 'Chloé', 'Dina'][hasard(4)] ?? 'Alice',
          jourDe(debut),
          jourDe(debut + hasard(6)),
        );
      });
      const dureeMin = 1 + hasard(3);
      expect(resume(meilleursCreneaux(dispos, dureeMin, '2027-01-01'))).toEqual(
        creneauxNaifs(dispos, dureeMin),
      );
    }
  });

  it('reste rapide pour un grand groupe : 50 membres × 100 disponibilités', () => {
    const dispos = Array.from({ length: 50 }, (_, m) =>
      Array.from({ length: 100 }, (__, k) => {
        const debut = Date.UTC(2027, 0, 1) + (k * 7 + (m % 5)) * 86_400_000;
        const jour = (t: number) => new Date(t).toISOString().slice(0, 10);
        return dispo(`M${String(m)}`, jour(debut), jour(debut + (2 + (m % 3)) * 86_400_000));
      }),
    ).flat();
    const avant = performance.now();
    expect(meilleursCreneaux(dispos, 2, '2027-01-01')).toHaveLength(CRENEAUX_MAX);
    expect(performance.now() - avant).toBeLessThan(500);
  });
});

describe('schemaDemandeCreneaux', () => {
  const lireDemande = (requete: unknown) => schemaDemandeCreneaux.safeParse(requete);

  it('prend 2 jours par défaut et accepte une durée réglée', () => {
    expect(lireDemande({}).data).toEqual({ dureeMin: 2 });
    expect(lireDemande({ dureeMin: '5' }).data).toEqual({ dureeMin: 5 });
  });

  it('refuse une durée nulle, trop longue, non entière ou un paramètre inconnu', () => {
    for (const dureeMin of ['0', '61', '2.5', 'deux', '-1', ['2', '3']]) {
      expect(lireDemande({ dureeMin }).success).toBe(false);
    }
    expect(lireDemande({ autre: '1' }).success).toBe(false);
  });
});
