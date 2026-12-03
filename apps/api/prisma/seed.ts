// Seed de démonstration : 3 utilisateurs et un groupe. Idempotent (relançable).
// Lancement : npm run db:seed -w @allonzy/api (lit DATABASE_URL dans apps/api/.env).
import { creerClientPrisma, RoleMembre } from '../src/base';

const url = process.env.DATABASE_URL;
if (!url) throw new Error('DATABASE_URL manquante (voir apps/api/.env.example).');
// Garde-fou : seulement en développement ou en test déclarés (jamais si NODE_ENV est vide).
if (process.env.NODE_ENV !== 'development' && process.env.NODE_ENV !== 'test')
  throw new Error('Seed de démonstration réservé à NODE_ENV=development ou test.');

const prisma = creerClientPrisma(url);

// Sans mot de passe : la connexion des comptes de démo viendra avec T13.3.
const personnes = [
  { pseudo: 'Alice', prenom: 'Alice', email: 'alice@exemple.test' },
  { pseudo: 'Bruno_42', prenom: 'Bruno', email: 'bruno@exemple.test' },
  { pseudo: 'chloe-v', prenom: 'Chloé', email: 'chloe@exemple.test' },
];

async function semer(): Promise<void> {
  const utilisateurs = [];
  for (const p of personnes) {
    utilisateurs.push(
      await prisma.utilisateur.upsert({
        where: { email: p.email },
        update: {},
        create: { ...p, pseudoCle: p.pseudo.toLowerCase() },
      }),
    );
  }

  const nom = 'Week-end à Lisbonne';
  const groupe =
    (await prisma.groupe.findFirst({ where: { nom } })) ??
    (await prisma.groupe.create({
      data: {
        nom,
        paysCode: 'PT',
        ville: 'Lisbonne',
        dateDebut: new Date('2027-04-10'),
        dateFin: new Date('2027-04-13'),
        devise: 'EUR',
      },
    }));

  for (const [i, u] of utilisateurs.entries()) {
    await prisma.membre.upsert({
      where: { groupeId_utilisateurId: { groupeId: groupe.id, utilisateurId: u.id } },
      update: {},
      create: {
        groupeId: groupe.id,
        utilisateurId: u.id,
        role: i === 0 ? RoleMembre.ADMIN : RoleMembre.MEMBRE,
      },
    });
  }
  process.stdout.write(`Seed : ${String(utilisateurs.length)} utilisateurs, groupe « ${nom} ».\n`);
}

try {
  await semer();
} finally {
  await prisma.$disconnect();
}
