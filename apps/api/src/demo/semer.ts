// Données de démonstration (T14.6) : comptes connectables et un voyage réaliste pour les démos
// et les tests à la main. Idempotent : relancer remet les comptes et le groupe dans l'état décrit.
// À enrichir à chaque release (dépenses, messages, activités) quand leurs tables existeront.
import { CONDITIONS_UTILISATION } from '@allonzy/shared';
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
/** Au-delà, bcrypt tronque et la connexion (schemaConnexion) refuse le mot de passe. */
const OCTETS_MAX_MOT_DE_PASSE = 72;
const HOTES_LOCAUX = ['127.0.0.1', 'localhost', '[::1]'];

/**
 * Vérifie qu'on peut semer, sans rien supposer de la production : NODE_ENV development ou test
 * déclaré (jamais vide ni production), base sur la machine locale ou sur un hôte listé dans
 * SEED_HOTES_AUTORISES.
 */
export function verifierBaseDemo(env: NodeJS.ProcessEnv): void {
  if (env.NODE_ENV !== 'development' && env.NODE_ENV !== 'test') {
    throw new Error('Seed de démonstration réservé à NODE_ENV=development ou test.');
  }
  const base = URL.canParse(env.DATABASE_URL ?? '') ? new URL(env.DATABASE_URL ?? '') : null;
  // Le pilote pg préfère `?host=` à l'hôte de l'adresse : il contournerait ce contrôle.
  if (base?.searchParams.has('host') || base?.searchParams.has('hostaddr')) {
    throw new Error('Seed refusé : paramètre « host » interdit dans DATABASE_URL.');
  }
  const hote = base?.hostname ?? '';
  const autorises = (env.SEED_HOTES_AUTORISES ?? '')
    .split(',')
    .map((h) => h.trim().toLowerCase())
    .filter(Boolean);
  if (!hote || ![...HOTES_LOCAUX, ...autorises].includes(hote.toLowerCase())) {
    throw new Error(
      `Seed refusé sur l'hôte « ${hote} » : base locale seulement, ou hôte listé dans SEED_HOTES_AUTORISES.`,
    );
  }
}

/**
 * Même contrôle pour les comptes connectables, dont le mot de passe commun est fourni hors du dépôt
 * (SEED_MOT_DE_PASSE). Renvoie ce mot de passe.
 */
export function verifierEnvironnementDemo(env: NodeJS.ProcessEnv): string {
  verifierBaseDemo(env);
  const motDePasse = env.SEED_MOT_DE_PASSE ?? '';
  if (
    motDePasse.length < LONGUEUR_MIN_MOT_DE_PASSE ||
    Buffer.byteLength(motDePasse, 'utf8') > OCTETS_MAX_MOT_DE_PASSE
  ) {
    throw new Error(
      `SEED_MOT_DE_PASSE manquant ou de mauvaise longueur (${String(LONGUEUR_MIN_MOT_DE_PASSE)} caractères à ${String(OCTETS_MAX_MOT_DE_PASSE)} octets).`,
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
  // Tout ou rien : un seed interrompu ne laisse pas de groupe sans Alice (donc introuvable).
  return prisma.$transaction(async (tx) => {
    // Groupe de démo : celui de ce nom dont Alice est membre (y compris celui d'un seed antérieur).
    const nom = 'Week-end à Lisbonne';
    const existant = await tx.groupe.findFirst({
      where: { nom, membres: { some: { utilisateur: { email: COMPTES_DEMO[0].email } } } },
      orderBy: { creeLe: 'asc' },
    });
    const groupe =
      existant ??
      (await tx.groupe.create({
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
      // Profil créé, e-mail vérifié et conditions acceptées : le compte s'ouvre sur l'accueil.
      const etat = {
        motDePasseHash,
        supprimeLe: null,
        profilCreeLe: maintenant,
        emailVerifieLe: maintenant,
        conditionsVersion: CONDITIONS_UTILISATION.version,
        conditionsAccepteesLe: maintenant,
      };
      const utilisateur = await tx.utilisateur.upsert({
        where: { email: profil.email },
        update: { ...profil, pseudoCle: profil.pseudo.toLowerCase(), ...etat },
        create: { ...profil, pseudoCle: profil.pseudo.toLowerCase(), ...etat },
      });
      if (!role) continue;
      await tx.membre.upsert({
        where: { groupeId_utilisateurId: { groupeId: groupe.id, utilisateurId: utilisateur.id } },
        update: { role, partiLe: null },
        create: { groupeId: groupe.id, utilisateurId: utilisateur.id, role },
      });
    }

    return { utilisateurs: COMPTES_DEMO.length, groupe: groupe.nom };
  });
}
