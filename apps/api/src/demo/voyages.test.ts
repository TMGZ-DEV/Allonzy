// Voyages de démonstration : contenu, relance sans doublon et compte réel intact (allonzy_test).
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import type { PrismaClient } from '../base';
import { preparerBaseDeTest, urlDeTest } from '../test/base-de-test';
import { AMIS, VOYAGES } from './voyages.donnees';
import { semerVoyages } from './voyages';

const url = urlDeTest();
const LISBONNE = VOYAGES[0]?.id ?? '';
const MAINTENANT = new Date('2026-12-23T12:00:00.000Z');

describe('Contenu des voyages', () => {
  it('compte sept voyages terminés dans quatre pays', () => {
    const termines = VOYAGES.filter((v) => new Date(v.fin) < MAINTENANT);
    expect(termines).toHaveLength(7);
    expect(new Set(termines.map((v) => v.paysCode)).size).toBe(4);
  });
});

describe.skipIf(!url)('semerVoyages (allonzy_test)', () => {
  let prisma: PrismaClient;
  const emails = [...Object.values(AMIS).map((a) => a.email), 'voyageur@voyages.test'];

  async function nettoyer(): Promise<void> {
    await prisma.groupe.deleteMany({ where: { id: { in: VOYAGES.map((v) => v.id) } } });
    await prisma.utilisateur.deleteMany({ where: { email: { in: emails } } });
  }

  beforeAll(async () => {
    prisma = preparerBaseDeTest(url);
    await nettoyer();
    await prisma.utilisateur.create({
      data: { pseudo: 'Voyageur', pseudoCle: 'voyageur', email: 'voyageur@voyages.test' },
    });
  });

  afterAll(async () => {
    await nettoyer();
    await prisma.$disconnect();
  });

  it('refuse un pseudo inconnu, sans rien créer', async () => {
    await expect(semerVoyages(prisma, { pseudo: 'personne-ici' })).rejects.toThrow(/Aucun compte/);
    expect(await prisma.groupe.count({ where: { id: LISBONNE } })).toBe(0);
  });

  it.each([
    ['le pseudo d’un ami', { pseudo: 'Hugo', pseudoCle: 'hugo', email: 'vrai@voyages.test' }],
    [
      'l’adresse d’un ami',
      {
        pseudo: 'AutreAmiDemo',
        pseudoCle: 'autreamidemo',
        email: AMIS.hugo.email,
        motDePasseHash: 'empreinte',
      },
    ],
  ])('s’arrête sans rien créer si un vrai compte a pris %s', async (_cas, data) => {
    const { id } = await prisma.utilisateur.create({ data });
    try {
      await expect(semerVoyages(prisma, { pseudo: 'Voyageur' })).rejects.toThrow(/vrai compte/);
      expect(await prisma.groupe.count({ where: { id: LISBONNE } })).toBe(0);
    } finally {
      await prisma.utilisateur.delete({ where: { id } });
    }
  });

  it('crée les voyages une seule fois et garde les changements faits entre-temps', async () => {
    const compte = await prisma.utilisateur.findUniqueOrThrow({ where: { pseudoCle: 'voyageur' } });
    const premier = await semerVoyages(prisma, { pseudo: 'VOYAGEUR', maintenant: MAINTENANT });
    expect(premier.crees).toHaveLength(VOYAGES.length);

    await prisma.groupe.update({ where: { id: LISBONNE }, data: { mot: 'vivement avril' } });
    const second = await semerVoyages(prisma, { pseudo: 'Voyageur' });
    expect(second).toEqual({ crees: [], dejaLa: VOYAGES.map((v) => v.nom) });

    const lisbonne = await prisma.groupe.findUniqueOrThrow({
      where: { id: LISBONNE },
      include: { depenses: true, membres: true, photos: true },
    });
    expect(lisbonne.mot).toBe('vivement avril');
    expect(lisbonne.depenses.reduce((t, d) => t + d.montantCentimes, 0)).toBe(124_000);
    expect(lisbonne.photos).toHaveLength(0);
    // Trois messages arrivés après la dernière lecture du compte réel.
    const vuLe = lisbonne.membres.find((m) => m.utilisateurId === compte.id)?.messagesVusLe;
    expect(
      await prisma.message.count({ where: { groupeId: LISBONNE, creeLe: { gt: vuLe } } }),
    ).toBe(3);

    expect(await prisma.utilisateur.findUniqueOrThrow({ where: { id: compte.id } })).toEqual(
      compte,
    );
    const amis = await prisma.utilisateur.findMany({
      where: { email: { endsWith: '@voyages.test' } },
    });
    expect(amis.every((a) => a.motDePasseHash === null)).toBe(true);
  });
});
