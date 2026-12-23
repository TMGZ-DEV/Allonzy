import {
  clePseudo,
  type Groupe,
  type MembreAjoute,
  type MembreGroupe,
  type schemaCreationGroupe,
} from '@allonzy/shared';
import type { z } from 'zod';

import { Prisma, type PrismaClient, RoleMembre } from '../base';
import { ErreurApi } from '../erreurs';

/** Corps de POST /groupes après validation (ville vide ramenée à null, devise par défaut posée). */
type GroupeValide = z.output<typeof schemaCreationGroupe>;

/** Jour AAAA-MM-JJ d'une colonne `@db.Date` (lue par Prisma à minuit UTC). */
function jour(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/** Colonnes du groupe renvoyées au mobile (type `Groupe`, sans le rôle). */
const CHAMPS_GROUPE = {
  id: true,
  nom: true,
  paysCode: true,
  ville: true,
  dateDebut: true,
  dateFin: true,
  devise: true,
} as const;

const estConflitUnicite = (err: unknown) =>
  err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002';

function dejaMembre(): ErreurApi {
  return new ErreurApi(409, 'DEJA_MEMBRE', 'Cette personne fait déjà partie du groupe.');
}

export interface OptionsGroupes {
  /** Prévient l'utilisateur ajouté à un groupe (temps réel), pour qu'il le voie aussitôt. */
  surMembreAjoute?: (groupeId: string, utilisateurId: string) => void;
  /** Sort le membre retiré des salons temps réel du groupe et l'en avertit. */
  surMembreRetire?: (groupeId: string, utilisateurId: string) => void;
  /** Efface du stockage une photo de galerie d'un groupe supprimé (T07.1). Une erreur est ignorée. */
  effacerPhotoGalerie?: (groupeId: string, cle: string) => Promise<void>;
}

export class ServiceGroupes {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly options: OptionsGroupes = {},
  ) {}

  /** Crée le groupe et en fait de son créateur l'administrateur, dans une seule écriture. */
  async creer(utilisateurId: string, groupe: GroupeValide): Promise<Groupe> {
    const compte = await this.prisma.utilisateur.findFirst({
      where: { id: utilisateurId, supprimeLe: null },
      select: { profilCreeLe: true },
    });
    if (!compte) throw new ErreurApi(401, 'SESSION_INVALIDE', 'Session expirée, reconnecte-toi.');
    if (!compte.profilCreeLe) {
      throw new ErreurApi(403, 'PROFIL_REQUIS', 'Crée ton profil avant de créer un groupe.');
    }

    const cree = await this.prisma.groupe.create({
      data: {
        nom: groupe.nom,
        paysCode: groupe.paysCode,
        ville: groupe.ville,
        // Minuit UTC : la colonne `date` garde le jour tel quel, sans décalage de fuseau.
        dateDebut: new Date(`${groupe.dateDebut}T00:00:00Z`),
        dateFin: new Date(`${groupe.dateFin}T00:00:00Z`),
        devise: groupe.devise,
        membres: { create: { utilisateurId, role: RoleMembre.ADMIN } },
      },
      select: CHAMPS_GROUPE,
    });
    return {
      ...cree,
      dateDebut: jour(cree.dateDebut),
      dateFin: jour(cree.dateFin),
      role: RoleMembre.ADMIN,
    };
  }

  /**
   * Groupes dont l'utilisateur est membre actif (groupes quittés ou dont il a été retiré exclus),
   * par date de début croissante. Le classement « à venir et en cours » / « terminés » dépend du
   * jour de l'appareil : l'app le fait avec `classerGroupes`.
   */
  async listerMesGroupes(utilisateurId: string): Promise<Groupe[]> {
    const adhesions = await this.prisma.membre.findMany({
      // Même définition du membre actif que `acces.ts` : un compte supprimé ne voit plus rien.
      where: { utilisateurId, partiLe: null, utilisateur: { supprimeLe: null } },
      orderBy: [
        { groupe: { dateDebut: 'asc' } },
        { groupe: { dateFin: 'asc' } },
        { groupeId: 'asc' },
      ],
      select: { role: true, groupe: { select: CHAMPS_GROUPE } },
    });
    return adhesions.map(({ role, groupe }) => ({
      ...groupe,
      dateDebut: jour(groupe.dateDebut),
      dateFin: jour(groupe.dateFin),
      role,
    }));
  }

  /**
   * Ajoute au groupe le compte de ce pseudo (profil créé, compte non supprimé). L'appelant a
   * vérifié le rôle d'administrateur. Un ancien membre (parti ou retiré) revient comme simple
   * membre ; un membre actif est refusé.
   */
  async ajouterMembre(groupeId: string, pseudo: string): Promise<MembreAjoute> {
    const compte = await this.prisma.utilisateur.findFirst({
      where: { pseudoCle: clePseudo(pseudo), supprimeLe: null, profilCreeLe: { not: null } },
      select: { id: true, pseudo: true },
    });
    if (!compte) {
      throw new ErreurApi(404, 'UTILISATEUR_INCONNU', 'Aucun compte ne porte ce pseudo.');
    }
    const utilisateurId = compte.id;
    const existant = await this.prisma.membre.findUnique({
      where: { groupeId_utilisateurId: { groupeId, utilisateurId } },
      select: { partiLe: true },
    });
    if (existant && !existant.partiLe) throw dejaMembre();
    if (existant) {
      // Filtre sur `partiLe` : un retour simultané par lien ou par un autre ajout ne compte qu'une fois.
      const { count } = await this.prisma.membre.updateMany({
        where: { groupeId, utilisateurId, partiLe: { not: null } },
        // Un retour repart des réglages par défaut, notifications comprises (T11.0).
        data: {
          partiLe: null,
          role: RoleMembre.MEMBRE,
          rejointLe: new Date(),
          notificationsCoupees: false,
          messagesVusLe: new Date(),
          photosVuesLe: new Date(),
        },
      });
      if (count === 0) throw dejaMembre();
    } else {
      try {
        await this.prisma.membre.create({ data: { groupeId, utilisateurId } });
      } catch (err) {
        if (estConflitUnicite(err)) throw dejaMembre();
        throw err;
      }
    }
    try {
      this.options.surMembreAjoute?.(groupeId, utilisateurId);
    } catch {
      // Le signal ne sert qu'à rafraîchir l'affichage : l'ajout, déjà fait, reste un succès.
    }
    return { utilisateurId, pseudo: compte.pseudo };
  }

  /**
   * Retrait logique d'un membre par l'administrateur (`adminId`, vérifié par l'appelant) :
   * `partiLe` est posé, la ligne et les dépenses restent. L'administrateur ne se retire pas
   * lui-même : il quitte le groupe (T02.6).
   */
  async retirerMembre(groupeId: string, adminId: string, utilisateurId: string): Promise<void> {
    if (utilisateurId === adminId) {
      throw new ErreurApi(
        409,
        'ADMIN_NON_RETIRABLE',
        'L’administrateur ne peut pas se retirer : il doit quitter le groupe.',
      );
    }
    // Filtre sur `partiLe` : un membre déjà parti (ou un retrait simultané) ne compte qu'une fois.
    const { count } = await this.prisma.membre.updateMany({
      where: { groupeId, utilisateurId, partiLe: null },
      data: { partiLe: new Date() },
    });
    if (count === 0) {
      throw new ErreurApi(404, 'MEMBRE_INCONNU', 'Cette personne ne fait pas partie du groupe.');
    }
    try {
      this.options.surMembreRetire?.(groupeId, utilisateurId);
    } catch {
      // Le retrait est fait : l'accès est déjà coupé par le contrôle de chaque requête.
    }
  }

  /**
   * L'administrateur (`adminId`, vérifié par l'appelant) donne son rôle à un autre membre actif
   * (T02.7) et redevient simple membre. Les deux écritures sont dans une transaction et filtrées
   * sur le rôle : deux transferts simultanés ne font jamais deux administrateurs, le second est
   * refusé car l'appelant n'est plus administrateur.
   */
  async transfererAdmin(groupeId: string, adminId: string, utilisateurId: string): Promise<void> {
    if (utilisateurId === adminId) {
      throw new ErreurApi(409, 'DEJA_ADMIN', 'Tu es déjà l’administrateur du groupe.');
    }
    await this.prisma.$transaction(async (tx) => {
      // La ligne de l'administrateur est verrouillée : un transfert concurrent attend puis échoue.
      const cede = await tx.membre.updateMany({
        where: { groupeId, utilisateurId: adminId, role: RoleMembre.ADMIN, partiLe: null },
        data: { role: RoleMembre.MEMBRE },
      });
      if (cede.count === 0) {
        throw new ErreurApi(
          403,
          'ADMIN_REQUIS',
          'Seul l’administrateur du groupe peut faire cette action.',
        );
      }
      const recu = await tx.membre.updateMany({
        where: {
          groupeId,
          utilisateurId,
          role: RoleMembre.MEMBRE,
          partiLe: null,
          utilisateur: { supprimeLe: null },
        },
        data: { role: RoleMembre.ADMIN },
      });
      // Sans destinataire valable, l'exception annule aussi la première écriture.
      if (recu.count === 0) {
        throw new ErreurApi(404, 'MEMBRE_INCONNU', 'Cette personne ne fait pas partie du groupe.');
      }
    });
  }

  /**
   * L'utilisateur (membre actif, vérifié par l'appelant) quitte le groupe (T02.6). Un simple
   * membre part comme dans un retrait : `partiLe` est posé, ses dépenses restent. L'administrateur
   * doit d'abord transférer son rôle (T02.7), sauf s'il est le dernier membre actif : le groupe
   * est alors supprimé avec ses données.
   */
  async quitter(groupeId: string, utilisateurId: string): Promise<void> {
    // Filtre sur le rôle et `partiLe` : un départ simultané ne compte qu'une fois.
    const { count } = await this.prisma.membre.updateMany({
      where: { groupeId, utilisateurId, role: RoleMembre.MEMBRE, partiLe: null },
      data: { partiLe: new Date() },
    });
    if (count === 0) await this.supprimerSiDernierAdmin(groupeId, utilisateurId);
    try {
      this.options.surMembreRetire?.(groupeId, utilisateurId);
    } catch {
      // Le départ est fait : l'accès est déjà coupé par le contrôle de chaque requête.
    }
  }

  /** Départ de l'administrateur : le groupe n'est supprimé que s'il n'y reste aucun autre membre actif. */
  private async supprimerSiDernierAdmin(groupeId: string, adminId: string): Promise<void> {
    // Une seule requête conditionnelle : pas de fenêtre entre le décompte et la suppression.
    // shortcut: un ajout validé pendant cette requête même peut être emporté avec le groupe.
    // Clés des photos lues avant : la cascade efface les lignes, pas les fichiers sur Garage.
    // shortcut: une photo validée entre cette lecture et la suppression reste orpheline sur Garage.
    const photos = await this.prisma.photo.findMany({ where: { groupeId }, select: { cle: true } });
    const { count } = await this.prisma.groupe.deleteMany({
      where: {
        id: groupeId,
        membres: {
          some: { utilisateurId: adminId, role: RoleMembre.ADMIN, partiLe: null },
          none: {
            utilisateurId: { not: adminId },
            partiLe: null,
            utilisateur: { supprimeLe: null },
          },
        },
      },
    });
    if (count > 0) {
      const { effacerPhotoGalerie } = this.options;
      if (effacerPhotoGalerie) {
        for (const { cle } of photos)
          await effacerPhotoGalerie(groupeId, cle).catch(() => undefined);
      }
      return;
    }
    const adhesion = await this.prisma.membre.findFirst({
      where: { groupeId, utilisateurId: adminId, partiLe: null },
      select: { role: true },
    });
    if (adhesion?.role === RoleMembre.ADMIN) {
      throw new ErreurApi(
        409,
        'ADMIN_DOIT_TRANSFERER',
        'Transfère d’abord ton rôle d’administrateur à un autre membre.',
      );
    }
    // Déjà parti (départ simultané) : même réponse qu'à un non-membre.
    throw new ErreurApi(403, 'ACCES_REFUSE', 'Tu n’as pas accès à ce groupe.');
  }

  /**
   * Membres actifs du groupe (partis, retirés et comptes supprimés exclus), l'administrateur
   * en tête puis par pseudo. L'appelant a vérifié que l'utilisateur connecté en est membre.
   */
  async listerMembres(groupeId: string): Promise<MembreGroupe[]> {
    const membres = await this.prisma.membre.findMany({
      where: { groupeId, partiLe: null, utilisateur: { supprimeLe: null } },
      // L'énumération RoleMembre déclare ADMIN avant MEMBRE : l'ordre croissant le met en tête.
      orderBy: [{ role: 'asc' }, { utilisateur: { pseudoCle: 'asc' } }],
      select: { role: true, utilisateur: { select: { id: true, pseudo: true } } },
    });
    return membres.map(({ role, utilisateur }) => ({
      utilisateurId: utilisateur.id,
      pseudo: utilisateur.pseudo,
      role,
    }));
  }
}
