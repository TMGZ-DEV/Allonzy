import type { PrismaClient } from '../base';

const UN_JOUR_MS = 24 * 60 * 60 * 1000;

/**
 * Pays distincts (code ISO) des voyages terminés de l'utilisateur (T01.4). Un voyage est terminé
 * quand sa date de fin est passée, au jour UTC de `maintenant` (comme les disponibilités) : valeur
 * calculée, pas un statut. Un groupe quitté avant la fin de son dernier jour ne compte pas.
 */
export async function compterPaysVisites(
  prisma: PrismaClient,
  utilisateurId: string,
  maintenant: Date = new Date(),
): Promise<number> {
  const aujourdhui = new Date(`${maintenant.toISOString().slice(0, 10)}T00:00:00Z`);
  const adhesions = await prisma.membre.findMany({
    where: { utilisateurId, groupe: { dateFin: { lt: aujourdhui } } },
    select: { partiLe: true, groupe: { select: { paysCode: true, dateFin: true } } },
  });
  const pays = new Set(
    adhesions
      .filter(
        ({ partiLe, groupe }) =>
          partiLe === null || partiLe.getTime() >= groupe.dateFin.getTime() + UN_JOUR_MS,
      )
      .map(({ groupe }) => groupe.paysCode),
  );
  return pays.size;
}
