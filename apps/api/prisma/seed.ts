// Seed de démonstration (T14.6) : voir src/demo/semer.ts et la section API du README.
// Lancement : npm run db:seed -w @allonzy/api (lit DATABASE_URL et SEED_MOT_DE_PASSE dans apps/api/.env).
import { creerClientPrisma } from '../src/base';
import { semerDemo, verifierEnvironnementDemo } from '../src/demo/semer';

const url = process.env.DATABASE_URL;
if (!url) throw new Error('DATABASE_URL manquante (voir apps/api/.env.example).');
const motDePasse = verifierEnvironnementDemo(process.env);

const prisma = creerClientPrisma(url);
try {
  const bilan = await semerDemo(prisma, { motDePasse });
  process.stdout.write(
    `Seed : ${String(bilan.utilisateurs)} comptes, groupe « ${bilan.groupe} ».\n`,
  );
} finally {
  await prisma.$disconnect();
}
