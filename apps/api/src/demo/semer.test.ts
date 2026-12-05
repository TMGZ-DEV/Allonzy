// Données de démonstration (T14.6, #121) : garde-fous et seed relançable sur allonzy_test.
import bcrypt from 'bcryptjs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import type { PrismaClient } from '../base';
import { preparerBaseDeTest, urlDeTest } from '../test/base-de-test';
import { COMPTES_DEMO, semerDemo, verifierEnvironnementDemo } from './semer';

const MOT_DE_PASSE = 'demo-de-test-123';
const emails = COMPTES_DEMO.map((c) => c.email);

describe('Garde-fous du seed de démonstration', () => {
  it('accepte development et test avec un mot de passe fourni', () => {
    expect(
      verifierEnvironnementDemo({ NODE_ENV: 'development', SEED_MOT_DE_PASSE: MOT_DE_PASSE }),
    ).toBe(MOT_DE_PASSE);
    expect(verifierEnvironnementDemo({ NODE_ENV: 'test', SEED_MOT_DE_PASSE: MOT_DE_PASSE })).toBe(
      MOT_DE_PASSE,
    );
  });

  it.each([undefined, '', 'production', 'staging'])('refuse NODE_ENV=%s', (NODE_ENV) => {
    expect(() => verifierEnvironnementDemo({ NODE_ENV, SEED_MOT_DE_PASSE: MOT_DE_PASSE })).toThrow(
      /NODE_ENV/,
    );
  });

  it.each([undefined, '', 'court'])(
    'refuse un mot de passe absent ou trop court (%s)',
    (SEED_MOT_DE_PASSE) => {
      expect(() =>
        verifierEnvironnementDemo({ NODE_ENV: 'development', SEED_MOT_DE_PASSE }),
      ).toThrow(/SEED_MOT_DE_PASSE/);
    },
  );
});

const url = urlDeTest();

describe.skipIf(!url)('Seed de démonstration (allonzy_test)', () => {
  let prisma: PrismaClient;

  async function nettoyer(): Promise<void> {
    // Base de test seulement : tout groupe d'un compte de démo, puis les comptes.
    await prisma.groupe.deleteMany({
      where: { membres: { some: { utilisateur: { email: { in: emails } } } } },
    });
    await prisma.utilisateur.deleteMany({ where: { email: { in: emails } } });
  }

  beforeAll(async () => {
    prisma = preparerBaseDeTest(url);
    await nettoyer();
  });

  afterAll(async () => {
    await nettoyer();
    await prisma.$disconnect();
  });

  it('crée des comptes connectables et un groupe avec un admin et des membres, deux fois sans doublon', async () => {
    await semerDemo(prisma, { motDePasse: 'ancien-mot-de-passe', coutBcrypt: 4 });
    // Un compte de démo abîmé entre deux lancements est remis en état.
    await prisma.utilisateur.update({
      where: { email: 'bruno@exemple.test' },
      data: { supprimeLe: new Date() },
    });
    const bilan = await semerDemo(prisma, { motDePasse: MOT_DE_PASSE, coutBcrypt: 4 });
    expect(bilan).toEqual({ utilisateurs: 4, groupe: 'Week-end à Lisbonne' });

    const comptes = await prisma.utilisateur.findMany({ where: { email: { in: emails } } });
    expect(comptes).toHaveLength(4);
    for (const c of comptes) {
      expect(c.supprimeLe).toBeNull();
      expect(c.profilCreeLe).not.toBeNull();
      expect(c.emailVerifieLe).not.toBeNull();
      expect(c.motDePasseHash).not.toContain(MOT_DE_PASSE);
      expect(await bcrypt.compare(MOT_DE_PASSE, c.motDePasseHash ?? '')).toBe(true);
    }

    const groupes = await prisma.groupe.findMany({
      where: { membres: { some: { utilisateur: { email: { in: emails } } } } },
      select: { id: true },
    });
    expect(groupes).toHaveLength(1);
    const membres = await prisma.membre.findMany({
      where: { groupeId: groupes[0]?.id },
      select: { role: true, partiLe: true, utilisateur: { select: { email: true } } },
    });
    expect(membres).toHaveLength(3);
    expect(membres.filter((m) => m.role === 'ADMIN').map((m) => m.utilisateur.email)).toEqual([
      'alice@exemple.test',
    ]);
    expect(membres.every((m) => m.partiLe === null)).toBe(true);
    expect(membres.map((m) => m.utilisateur.email)).not.toContain('david@exemple.test');
  });
});
