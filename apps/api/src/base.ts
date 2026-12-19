import { PrismaPg } from '@prisma/adapter-pg';

import { PrismaClient } from './generated/prisma/client';

export { Prisma, RoleMembre } from './generated/prisma/client';
export type { FournisseurIdentite, ObjetJetonEmail, PrismaClient } from './generated/prisma/client';

/** Crée un client Prisma relié à PostgreSQL par le pilote `pg`. */
export function creerClientPrisma(urlBase: string): PrismaClient {
  return new PrismaClient({ adapter: new PrismaPg({ connectionString: urlBase }) });
}
