// Voyages de démonstration autour d'un compte existant : voir src/demo/voyages.ts.
// Lancement : npm run db:voyages -w @allonzy/api (lit DATABASE_URL et SEED_COMPTE dans apps/api/.env).
import { creerClientPrisma } from '../src/base';
import { verifierBaseDemo } from '../src/demo/semer';
import { semerVoyages } from '../src/demo/voyages';

verifierBaseDemo(process.env);
const pseudo = process.env.SEED_COMPTE;
if (!pseudo) throw new Error('SEED_COMPTE manquant : pseudo du compte qui reçoit les voyages.');

const prisma = creerClientPrisma(process.env.DATABASE_URL ?? '');
try {
  const { crees, dejaLa } = await semerVoyages(prisma, { pseudo });
  process.stdout.write(
    `Voyages créés : ${String(crees.length)} ; déjà présents, laissés tels quels : ${String(dejaLa.length)}.\n`,
  );
} finally {
  await prisma.$disconnect();
}
