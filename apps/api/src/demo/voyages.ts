// Voyages de démonstration autour d'un compte existant : quatre amis fictifs, deux voyages à venir et
// sept terminés, pour voir l'app remplie. Le compte lui-même n'est jamais modifié.
import {
  calculerSoldes,
  calculerVirements,
  clePseudo,
  CONDITIONS_UTILISATION,
  partsEgales,
} from '@allonzy/shared';

import { type Prisma, type PrismaClient, RoleMembre } from '../base';
import { AMIS, type Qui, type VoyageDemo, VOYAGES } from './voyages.donnees';

const DEVISE = 'EUR';
const MINUTE = 60_000;
const JOUR = 24 * 60 * MINUTE;

export interface BilanVoyages {
  crees: string[];
  dejaLa: string[];
}

/**
 * Crée les amis et les voyages qui manquent. Relançable : un voyage déjà là, reconnu à son
 * identifiant, est laissé tel quel, avec ce que l'utilisateur y a ajouté. Tout ou rien.
 */
export async function semerVoyages(
  prisma: PrismaClient,
  { pseudo, maintenant = new Date() }: { pseudo: string; maintenant?: Date },
): Promise<BilanVoyages> {
  return prisma.$transaction(
    async (tx) => {
      const compte = await tx.utilisateur.findUnique({
        where: { pseudoCle: clePseudo(pseudo), supprimeLe: null },
        select: { id: true },
      });
      if (!compte) throw new Error(`Aucun compte actif de pseudo « ${pseudo} ».`);

      const ids = new Map<Qui, string>([['moi', compte.id]]);
      for (const [qui, profil] of Object.entries(AMIS)) {
        await verifierAmi(tx, profil);
        const ami = await tx.utilisateur.upsert({
          where: { email: profil.email },
          update: {},
          create: {
            ...profil,
            pseudoCle: clePseudo(profil.pseudo),
            profilCreeLe: maintenant,
            emailVerifieLe: maintenant,
            conditionsVersion: CONDITIONS_UTILISATION.version,
            conditionsAccepteesLe: maintenant,
          },
          select: { id: true },
        });
        ids.set(qui as Qui, ami.id);
      }
      const idDe = (qui: Qui): string => {
        const trouve = ids.get(qui);
        if (!trouve) throw new Error(`Personne inconnue : ${qui}`);
        return trouve;
      };

      const existants = await tx.groupe.findMany({
        where: { id: { in: VOYAGES.map((v) => v.id) } },
        select: { id: true },
      });
      const bilan: BilanVoyages = { crees: [], dejaLa: [] };
      for (const voyage of VOYAGES) {
        if (existants.some((g) => g.id === voyage.id)) bilan.dejaLa.push(voyage.nom);
        else {
          await creerVoyage(tx, voyage, idDe, maintenant);
          bilan.crees.push(voyage.nom);
        }
      }
      return bilan;
    },
    { timeout: 30_000 },
  );
}

/** Un ami fictif n'a aucun moyen de se connecter : un vrai compte ne doit jamais prendre sa place. */
async function verifierAmi(
  tx: Prisma.TransactionClient,
  { email, pseudo }: { email: string; pseudo: string },
): Promise<void> {
  const compte = await tx.utilisateur.findFirst({
    where: { OR: [{ email }, { pseudoCle: clePseudo(pseudo) }] },
    select: { email: true, motDePasseHash: true, _count: { select: { identites: true } } },
  });
  if (!compte) return;
  if (compte.email !== email || compte.motDePasseHash !== null || compte._count.identites > 0) {
    throw new Error(`Un vrai compte utilise déjà le pseudo « ${pseudo} » ou l'adresse ${email}.`);
  }
}

async function creerVoyage(
  tx: Prisma.TransactionClient,
  voyage: VoyageDemo,
  idDe: (qui: Qui) => string,
  maintenant: Date,
): Promise<void> {
  const fin = new Date(voyage.fin);
  // Voyage terminé : sa vie s'arrête à son dernier jour. À venir : elle va jusqu'à maintenant.
  const dernier = fin < maintenant ? fin : maintenant;
  const avant = (duree: number) => new Date(dernier.getTime() - duree);
  const membres = voyage.membres.map(idDe);

  // Un message toutes les sept minutes, le dernier il y a cinq minutes.
  const messages = (voyage.messages ?? []).map((m, i, tous) => ({
    ...m,
    creeLe: avant((5 + (tous.length - 1 - i) * 7) * MINUTE),
  }));
  const dernierLu = messages.at(-1 - (voyage.nonLus ?? 0))?.creeLe ?? maintenant;

  await tx.groupe.create({
    data: {
      id: voyage.id,
      nom: voyage.nom,
      paysCode: voyage.paysCode,
      ville: voyage.ville,
      dateDebut: new Date(voyage.debut),
      dateFin: fin,
      devise: DEVISE,
      mot: voyage.mot,
      creeLe: avant(60 * JOUR),
      membres: {
        // Rejoints l'un après l'autre : leur ordre d'arrivée fixe leur couleur dans l'app.
        create: voyage.membres.map((qui, i) => ({
          utilisateurId: idDe(qui),
          role: qui === voyage.admin ? RoleMembre.ADMIN : RoleMembre.MEMBRE,
          rejointLe: avant(60 * JOUR - i * MINUTE),
          messagesVusLe: qui === 'moi' ? dernierLu : maintenant,
        })),
      },
      propositions: {
        create: (voyage.propositions ?? []).map(({ par, ...p }, i, tous) => ({
          ...p,
          auteurId: idDe(par),
          creeLe: avant((tous.length - i) * JOUR),
        })),
      },
      activites: {
        create: (voyage.activites ?? []).map(({ par, date, ...a }) => ({
          ...a,
          date: new Date(date),
          auteurId: idDe(par),
        })),
      },
      disponibilites: {
        create: (voyage.disponibilites ?? []).map(({ de, debut, fin: jusquAu }) => ({
          utilisateurId: idDe(de),
          debut: new Date(debut),
          fin: new Date(jusquAu),
        })),
      },
      liste: voyage.liste
        ? {
            create: {
              elements: {
                create: voyage.liste.map(({ libelle, faitPar }, i, tous) => ({
                  libelle,
                  fait: faitPar !== undefined,
                  faitParId: faitPar && idDe(faitPar),
                  creeLe: avant((tous.length - i) * MINUTE),
                })),
              },
            },
          }
        : undefined,
    },
  });

  const mouvements = voyage.depenses.map((d) => {
    const montantCentimes = Math.round(d.euros * 100);
    const parts = partsEgales(montantCentimes, membres.length);
    return {
      ...d,
      montantCentimes,
      payeurId: idDe(d.par),
      parts: membres.map((utilisateurId, i) => ({ utilisateurId, partCentimes: parts[i] ?? 0 })),
    };
  });
  for (const [i, d] of mouvements.entries()) {
    await tx.depense.create({
      data: {
        groupeId: voyage.id,
        titre: d.titre,
        montantCentimes: d.montantCentimes,
        devise: DEVISE,
        date: new Date(d.date),
        payeurId: d.payeurId,
        creeParId: d.payeurId,
        creeLe: avant((mouvements.length - i) * MINUTE),
        participations: { create: d.parts },
      },
    });
  }
  if (voyage.solde) {
    const soldes = [...calculerSoldes(membres, mouvements)].map(([id, soldeCentimes]) => ({
      id,
      soldeCentimes,
    }));
    await tx.remboursement.createMany({
      data: calculerVirements(soldes).map((v) => ({
        groupeId: voyage.id,
        deId: v.de.id,
        aId: v.a.id,
        montantCentimes: v.montantCentimes,
        devise: DEVISE,
        creeParId: v.a.id,
        creeLe: dernier,
      })),
    });
  }

  for (const { de, texte, sondage, creeLe } of messages) {
    const message = await tx.message.create({
      data: { groupeId: voyage.id, auteurId: idDe(de), contenu: texte, creeLe },
      select: { id: true },
    });
    for (const [position, [libelle, votants]] of (sondage ?? []).entries()) {
      await tx.optionSondage.create({
        data: {
          messageId: message.id,
          libelle,
          position,
          votes: { create: votants.map((qui) => ({ utilisateurId: idDe(qui) })) },
        },
      });
    }
  }
}
