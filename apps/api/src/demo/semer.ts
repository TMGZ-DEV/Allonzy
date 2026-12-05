// Données de démonstration (T14.6) : comptes connectables et un voyage réaliste pour les démos
// et les tests à la main. Idempotent : relancer remet les comptes et le groupe dans l'état décrit.
// À enrichir à chaque release (dépenses, messages, activités) quand leurs tables existeront.
import bcrypt from 'bcryptjs';

import { type PrismaClient, RoleMembre } from '../base';
import { COUT_BCRYPT } from '../auth/service';

/** Comptes de démo ; domaine réservé .test : aucun e-mail ne peut leur parvenir. */
export const COMPTES_DEMO = [
  { pseudo: 'Alice', prenom: 'Alice', email: 'alice@exemple.test', role: RoleMembre.ADMIN },
  { pseudo: 'Bruno_42', prenom: 'Bruno', email: 'bruno@exemple.test', role: RoleMembre.MEMBRE },
  { pseudo: 'chloe-v', prenom: 'Chloé', email: 'chloe@exemple.test', role: RoleMembre.MEMBRE },
  // Hors du groupe : pour essayer un lien d'invitation.
  { pseudo: 'david', prenom: 'David', email: 'david@exemple.test', role: null },
] as const;

const LONGUEUR_MIN_MOT_DE_PASSE = 12;

/**
 * Vérifie qu'on peut semer : NODE_ENV development ou test déclaré (jamais vide ni production)
 * et mot de passe de démo fourni hors du dépôt (SEED_MOT_DE_PASSE). Renvoie ce mot de passe.
 */
export function verifierEnvironnementDemo(env: NodeJS.ProcessEnv): string {
  if (env.NODE_ENV !== 'development' && env.NODE_ENV !== 'test') {
    throw new Error('Seed de démonstration réservé à NODE_ENV=development ou test.');
  }
  const motDePasse = env.SEED_MOT_DE_PASSE;
  if (!motDePasse || motDePasse.length < LONGUEUR_MIN_MOT_DE_PASSE) {
    throw new Error(
      `SEED_MOT_DE_PASSE manquant ou trop court (${String(LONGUEUR_MIN_MOT_DE_PASSE)} caractères au moins).`,
    );
  }
  return motDePasse;
}

export interface OptionsDemo {
  motDePasse: string;
  /** Coût bcrypt ; abaissé seulement par les tests. */
  coutBcrypt?: number;
}

export interface BilanDemo {
  utilisateurs: number;
  groupe: string;
}

export async function semerDemo(prisma: PrismaClient, options: OptionsDemo): Promise<BilanDemo> {
  const motDePasseHash = await bcrypt.hash(options.motDePasse, options.coutBcrypt ?? COUT_BCRYPT);
  const maintenant = new Date();

  // Groupe de démo : celui de ce nom dont Alice est membre (y compris celui d'un seed antérieur).
  const nom = 'Week-end à Lisbonne';
  const existant = await prisma.groupe.findFirst({
    where: { nom, membres: { some: { utilisateur: { email: COMPTES_DEMO[0].email } } } },
    orderBy: { creeLe: 'asc' },
  });
  const groupe =
    existant ??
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

  for (const { role, ...profil } of COMPTES_DEMO) {
    // Profil créé et e-mail vérifié : le compte s'ouvre directement sur l'accueil.
    const etat = {
      motDePasseHash,
      supprimeLe: null,
      profilCreeLe: maintenant,
      emailVerifieLe: maintenant,
    };
    const utilisateur = await prisma.utilisateur.upsert({
      where: { email: profil.email },
      update: { ...profil, pseudoCle: profil.pseudo.toLowerCase(), ...etat },
      create: { ...profil, pseudoCle: profil.pseudo.toLowerCase(), ...etat },
    });
    if (!role) continue;
    await prisma.membre.upsert({
      where: { groupeId_utilisateurId: { groupeId: groupe.id, utilisateurId: utilisateur.id } },
      update: { role, partiLe: null },
      create: { groupeId: groupe.id, utilisateurId: utilisateur.id, role },
    });
  }

  return { utilisateurs: COMPTES_DEMO.length, groupe: groupe.nom };
}
