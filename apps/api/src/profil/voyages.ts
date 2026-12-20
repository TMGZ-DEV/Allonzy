import type { PrismaClient } from '../base';

const UN_JOUR_MS = 24 * 60 * 60 * 1000;

/**
 * Voyages terminés de l'utilisateur, un par groupe. Un voyage est terminé quand sa date de fin est
 * passée, au jour UTC de `maintenant` (comme les disponibilités) : valeur calculée, pas un statut.
 * Un groupe quitté avant la fin de son dernier jour ne compte pas.
 */
async function voyagesTermines(prisma: PrismaClient, utilisateurId: string, maintenant: Date) {
  const aujourdhui = new Date(`${maintenant.toISOString().slice(0, 10)}T00:00:00Z`);
  const adhesions = await prisma.membre.findMany({
    where: { utilisateurId, groupe: { dateFin: { lt: aujourdhui } } },
    select: { partiLe: true, groupe: { select: { paysCode: true, dateFin: true } } },
  });
  return adhesions
    .filter(
      ({ partiLe, groupe }) =>
        partiLe === null || partiLe.getTime() >= groupe.dateFin.getTime() + UN_JOUR_MS,
    )
    .map(({ groupe }) => groupe);
}

/** Compteurs de voyages affichés sur le profil : voyages terminés (T01.5) et pays distincts (T01.4). */
export async function compterVoyages(
  prisma: PrismaClient,
  utilisateurId: string,
  maintenant: Date = new Date(),
): Promise<{ voyages: number; paysVisites: number }> {
  const voyages = await voyagesTermines(prisma, utilisateurId, maintenant);
  return {
    voyages: voyages.length,
    paysVisites: new Set(voyages.map(({ paysCode }) => paysCode)).size,
  };
}
