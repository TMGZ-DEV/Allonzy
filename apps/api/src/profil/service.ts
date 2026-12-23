import {
  clePseudo,
  CODE_CONDITIONS_PERIMEES,
  CODE_REVOCATION_APPLE_REQUISE,
  CONDITIONS_UTILISATION,
  type ExportDonnees,
  PSEUDO_ANCIEN_MEMBRE,
  type Profil,
  type CentreInteret,
  centresConnus,
  type schemaCreationProfil,
  type schemaSuppressionCompte,
} from '@allonzy/shared';
import type { z } from 'zod';

import { Prisma, type PrismaClient, RoleMembre } from '../base';
import { ErreurApi } from '../erreurs';
import { compterVoyages } from './voyages';

/** Corps de POST ou PUT /profil après validation (prénom et bio vides ramenés à null). */
type ProfilValide = z.output<typeof schemaCreationProfil>;

/** Corps de DELETE /profil après validation. */
type SuppressionValide = z.output<typeof schemaSuppressionCompte>;

/** Preuve d'une connexion Apple fraîche, pour révoquer l'accès chez Apple. */
export type PreuveApple = NonNullable<SuppressionValide['apple']>;

const SELECTION_PROFIL = { pseudo: true, prenom: true, bio: true, centresInteret: true } as const;

const iso = (date: Date) => date.toISOString();
const jour = (date: Date) => date.toISOString().slice(0, 10);

const sessionInvalide = () =>
  new ErreurApi(401, 'SESSION_INVALIDE', 'Session expirée, reconnecte-toi.');

export interface OptionsProfil {
  /**
   * Appelé après la suppression du compte, avec les groupes quittés (y compris ceux supprimés) :
   * retire l'utilisateur des salons temps réel et ferme ses connexions. Une erreur est ignorée.
   */
  surCompteSupprime?: (utilisateurId: string, groupeIds: string[]) => void;
  /**
   * Révoque l'accès Apple avant la suppression (exigé par l'App Store), avec la preuve d'une
   * connexion Apple fraîche reliée au compte ; lève une `ErreurApi` sinon. Absent (clé de
   * révocation non configurée) : un compte Apple est seulement délié.
   */
  revoquerApple?: (utilisateurId: string, preuve: PreuveApple) => Promise<void>;
  /** Efface une photo du compte dans le stockage, après la suppression. Une erreur est ignorée. */
  effacerPhoto?: (utilisateurId: string, cle: string) => Promise<void>;
  /** Efface une photo de galerie (T07.1) dans le stockage, après la suppression. Une erreur est ignorée. */
  effacerPhotoGalerie?: (groupeId: string, cle: string) => Promise<void>;
  /** Horloge, remplaçable dans les tests : fixe le jour qui sépare les voyages terminés. */
  maintenant?: () => Date;
}

export class ServiceProfil {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly options: OptionsProfil = {},
  ) {}

  /** Profil de l'utilisateur connecté (compte non supprimé). */
  async lire(utilisateurId: string): Promise<Profil> {
    const profil = await this.prisma.utilisateur.findFirst({
      where: { id: utilisateurId, supprimeLe: null },
      select: SELECTION_PROFIL,
    });
    if (!profil) throw sessionInvalide();
    return {
      ...profil,
      centresInteret: centresConnus(profil.centresInteret),
      ...(await compterVoyages(this.prisma, utilisateurId, this.options.maintenant?.())),
    };
  }

  /**
   * Remplace les centres d'intérêts (T01.3), déjà validés et dans l'ordre de la liste, à tout
   * moment, avant même la création du profil.
   */
  async modifierCentresInteret(
    utilisateurId: string,
    centresInteret: CentreInteret[],
  ): Promise<Profil> {
    const { count } = await this.prisma.utilisateur.updateMany({
      where: { id: utilisateurId, supprimeLe: null },
      data: { centresInteret },
    });
    if (count === 0) throw sessionInvalide();
    return this.lire(utilisateurId);
  }

  /**
   * Enregistre l'acceptation des conditions d'utilisation (T15.8), version et date. Seule la
   * version en vigueur est acceptée : une app restée sur un ancien texte reçoit un 409.
   */
  async accepterConditions(utilisateurId: string, version: number): Promise<void> {
    if (version !== CONDITIONS_UTILISATION.version) {
      throw new ErreurApi(
        409,
        CODE_CONDITIONS_PERIMEES,
        version < CONDITIONS_UTILISATION.version
          ? 'Les conditions d’utilisation ont changé : mets l’app à jour pour lire la nouvelle version.'
          : 'Ces conditions d’utilisation ne sont pas encore en vigueur. Réessaie plus tard.',
      );
    }
    // Version déjà acceptée : la date de la première acceptation est gardée.
    const { count } = await this.prisma.utilisateur.updateMany({
      where: {
        id: utilisateurId,
        supprimeLe: null,
        // `not` seul exclurait les comptes sans acceptation (NULL en SQL).
        OR: [{ conditionsVersion: null }, { conditionsVersion: { not: version } }],
      },
      data: { conditionsVersion: version, conditionsAccepteesLe: new Date() },
    });
    if (count === 0) await this.lire(utilisateurId);
  }

  /**
   * Remplace le pseudo provisoire de l'inscription par le profil choisi, une seule fois
   * (la modification passe par `modifier`). Le filtre `profilCreeLe: null` rend l'opération atomique.
   */
  async creer(utilisateurId: string, profil: ProfilValide): Promise<Profil> {
    const count = await this.ecrire(utilisateurId, profil, null);
    if (count === 1) return this.lire(utilisateurId);
    await this.lire(utilisateurId);
    throw new ErreurApi(409, 'PROFIL_DEJA_CREE', 'Ton profil existe déjà.');
  }

  /**
   * Modifie le profil déjà créé (T01.6). Les autres membres le voient à leur prochain
   * affichage : les listes de membres lisent le pseudo en base à chaque requête.
   */
  async modifier(utilisateurId: string, profil: ProfilValide): Promise<Profil> {
    const count = await this.ecrire(utilisateurId, profil, { not: null });
    if (count === 1) return this.lire(utilisateurId);
    await this.lire(utilisateurId);
    throw new ErreurApi(409, 'PROFIL_NON_CREE', 'Crée d’abord ton profil.');
  }

  /**
   * Supprime le compte de l'utilisateur connecté (T01.2), en une transaction :
   * - dans chaque groupe actif, un administrateur cède son rôle au membre actif le plus ancien
   *   (T02.7) ; un groupe sans autre membre actif est supprimé avec ses données ;
   * - l'utilisateur quitte tous ses groupes par retrait logique (`partiLe`, comme T02.3) :
   *   ses dépenses et ses messages restent, sous le pseudo « Ancien membre » ;
   * - e-mail, mot de passe, prénom, bio, centres d'intérêts (T01.3), photo, photos ajoutées
   *   aux galeries (T07.1), disponibilités (T09.1), liste personnelle (T06.4) et comptes Google ou Apple sont effacés ;
   *   les sessions sont fermées (jetons révoqués, jetons d'accès refusés par `supprimeLe`).
   * La ligne de l'utilisateur est gardée : dépenses, parts et messages la référencent.
   * Avant : l'accès Apple est révoqué chez Apple (T15.7) ; après : les photos sont effacées de Garage.
   */
  async supprimer(utilisateurId: string, corps: SuppressionValide = {}): Promise<void> {
    await this.revoquerApple(utilisateurId, corps);
    const maintenant = new Date();
    const { groupeIds, photoCle, photosGalerie } = await this.prisma.$transaction(async (tx) => {
      const avant = await tx.utilisateur.findFirst({
        where: { id: utilisateurId, supprimeLe: null },
        select: { photoCle: true },
      });
      // Écrit en premier : verrouille la ligne, une suppression simultanée attend puis échoue.
      const { count } = await tx.utilisateur.updateMany({
        where: { id: utilisateurId, supprimeLe: null },
        data: {
          email: null,
          emailVerifieLe: null,
          motDePasseHash: null,
          pseudo: PSEUDO_ANCIEN_MEMBRE,
          // Clé unique propre au compte, hors des pseudos permis (« ~ » y est interdit).
          pseudoCle: `~${utilisateurId.replaceAll('-', '')}`,
          prenom: null,
          bio: null,
          centresInteret: [],
          photoCle: null,
          supprimeLe: maintenant,
          sessionsDepuis: maintenant,
        },
      });
      if (count === 0) throw sessionInvalide();

      // Photos de galerie de l'utilisateur et de ses groupes supprimés faute d'autre membre :
      // lues avant que la cascade efface les lignes, effacées du stockage après la transaction.
      const photosGalerie = await tx.photo.findMany({
        where: { auteurId: utilisateurId },
        select: { groupeId: true, cle: true },
      });
      await tx.photo.deleteMany({ where: { auteurId: utilisateurId } });
      // « J'aime » (T07.8) : favoris personnels, sans usage une fois le compte supprimé.
      await tx.like.deleteMany({ where: { utilisateurId } });
      // Disponibilités (T09.1) : personnelles et sans usage une fois le membre parti.
      await tx.disponibilite.deleteMany({ where: { utilisateurId } });
      // Liste personnelle (T06.4) : visible par lui seul, sans usage une fois le compte supprimé.
      await tx.elementPersonnel.deleteMany({ where: { utilisateurId } });

      const adhesions = await tx.membre.findMany({
        where: { utilisateurId, partiLe: null },
        select: { groupeId: true, role: true },
      });
      // Successeurs choisis avant le départ ; promus après, car un groupe n'a qu'un
      // administrateur actif (index « Membre_un_admin_actif »).
      const promotions: string[] = [];
      for (const { groupeId, role } of adhesions) {
        const successeur = await tx.membre.findFirst({
          where: {
            groupeId,
            utilisateurId: { not: utilisateurId },
            partiLe: null,
            utilisateur: { supprimeLe: null },
          },
          orderBy: [{ rejointLe: 'asc' }, { id: 'asc' }],
          select: { id: true },
        });
        if (!successeur) {
          photosGalerie.push(
            ...(await tx.photo.findMany({
              where: { groupeId },
              select: { groupeId: true, cle: true },
            })),
          );
          await tx.groupe.delete({ where: { id: groupeId } });
        } else if (role === RoleMembre.ADMIN) promotions.push(successeur.id);
      }
      await tx.membre.updateMany({
        where: { utilisateurId, partiLe: null },
        data: { partiLe: maintenant, role: RoleMembre.MEMBRE },
      });
      await tx.membre.updateMany({
        where: { id: { in: promotions } },
        data: { role: RoleMembre.ADMIN },
      });
      await tx.identiteExterne.deleteMany({ where: { utilisateurId } });
      await tx.jetonEmail.deleteMany({ where: { utilisateurId } });
      // Plus aucune notification vers les téléphones du compte supprimé (T11.0).
      await tx.appareilNotification.deleteMany({ where: { utilisateurId } });
      await tx.jetonRafraichissement.updateMany({
        where: { utilisateurId, revoqueLe: null },
        data: { revoqueLe: maintenant },
      });
      return {
        groupeIds: adhesions.map((a) => a.groupeId),
        photoCle: avant?.photoCle ?? null,
        photosGalerie,
      };
    });
    try {
      this.options.surCompteSupprime?.(utilisateurId, groupeIds);
    } catch {
      // Le compte est supprimé : l'accès est déjà coupé par le contrôle de chaque requête.
    }
    if (photoCle && this.options.effacerPhoto) {
      // La clé n'est plus référencée : un échec laisse un objet orphelin, journalisé par l'appelant.
      await this.options.effacerPhoto(utilisateurId, photoCle).catch(() => undefined);
    }
    const { effacerPhotoGalerie } = this.options;
    if (effacerPhotoGalerie) {
      // Une à une : pas de rafale de requêtes vers Garage pour un groupe très fourni.
      for (const p of photosGalerie) {
        await effacerPhotoGalerie(p.groupeId, p.cle).catch(() => undefined);
      }
    }
  }

  /**
   * Un compte relié à Apple doit prouver une connexion Apple fraîche, sauf `sansRevocationApple`
   * (appareil sans connexion Apple) : l'identité est alors seulement déliée.
   */
  private async revoquerApple(utilisateurId: string, corps: SuppressionValide): Promise<void> {
    const { revoquerApple } = this.options;
    if (!revoquerApple || corps.sansRevocationApple) return;
    const relie = await this.prisma.identiteExterne.findFirst({
      where: { utilisateurId, fournisseur: 'APPLE', utilisateur: { supprimeLe: null } },
      select: { id: true },
    });
    if (!relie) return;
    if (!corps.apple) {
      throw new ErreurApi(
        409,
        CODE_REVOCATION_APPLE_REQUISE,
        'Confirme avec Apple pour supprimer ton compte.',
      );
    }
    await revoquerApple(utilisateurId, corps.apple);
  }

  /**
   * Export de toutes les données liées au compte (T15.7) : profil, connexions, groupes (même
   * quittés), dépenses payées, créées ou partagées, messages écrits. Jamais le mot de passe.
   */
  async exporter(utilisateurId: string): Promise<ExportDonnees> {
    const compte = await this.prisma.utilisateur.findFirst({
      where: { id: utilisateurId, supprimeLe: null },
      select: {
        id: true,
        email: true,
        emailVerifieLe: true,
        pseudo: true,
        prenom: true,
        bio: true,
        centresInteret: true,
        creeLe: true,
        conditionsVersion: true,
        conditionsAccepteesLe: true,
        identites: { select: { fournisseur: true, creeLe: true }, orderBy: { creeLe: 'asc' } },
      },
    });
    if (!compte) throw sessionInvalide();
    const [
      adhesions,
      depenses,
      messages,
      votes,
      propositions,
      activites,
      photos,
      likes,
      disponibilites,
      remboursements,
      listePersonnelle,
    ] = await Promise.all([
      this.prisma.membre.findMany({
        where: { utilisateurId },
        orderBy: { rejointLe: 'asc' },
        select: {
          role: true,
          rejointLe: true,
          partiLe: true,
          // Champs exportés seulement : une colonne ajoutée plus tard ne sort pas d'elle-même.
          groupe: {
            select: {
              id: true,
              nom: true,
              paysCode: true,
              ville: true,
              dateDebut: true,
              dateFin: true,
              devise: true,
            },
          },
        },
      }),
      this.prisma.depense.findMany({
        where: {
          OR: [
            { payeurId: utilisateurId },
            { creeParId: utilisateurId },
            { participations: { some: { utilisateurId } } },
          ],
        },
        orderBy: [{ date: 'asc' }, { creeLe: 'asc' }],
        select: {
          id: true,
          groupeId: true,
          titre: true,
          montantCentimes: true,
          devise: true,
          date: true,
          payeurId: true,
          creeParId: true,
          creeLe: true,
          participations: { where: { utilisateurId }, select: { partCentimes: true } },
        },
      }),
      this.prisma.message.findMany({
        where: { auteurId: utilisateurId },
        orderBy: [{ creeLe: 'asc' }, { id: 'asc' }],
        select: { id: true, groupeId: true, contenu: true, creeLe: true },
      }),
      this.prisma.voteSondage.findMany({
        where: { utilisateurId },
        orderBy: [{ modifieLe: 'asc' }, { messageId: 'asc' }],
        select: {
          messageId: true,
          modifieLe: true,
          message: { select: { groupeId: true } },
          option: { select: { libelle: true } },
        },
      }),
      this.prisma.propositionActivite.findMany({
        where: { auteurId: utilisateurId },
        orderBy: [{ creeLe: 'asc' }, { id: 'asc' }],
        select: {
          id: true,
          groupeId: true,
          titre: true,
          description: true,
          lieu: true,
          latitude: true,
          longitude: true,
          creeLe: true,
        },
      }),
      this.prisma.activiteCalendrier.findMany({
        where: { auteurId: utilisateurId },
        orderBy: [{ creeLe: 'asc' }, { id: 'asc' }],
        select: {
          id: true,
          groupeId: true,
          titre: true,
          date: true,
          heure: true,
          lieu: true,
          latitude: true,
          longitude: true,
          description: true,
          creeLe: true,
        },
      }),
      this.prisma.photo.findMany({
        where: { auteurId: utilisateurId },
        orderBy: [{ creeLe: 'asc' }, { id: 'asc' }],
        select: { id: true, groupeId: true, creeLe: true },
      }),
      this.prisma.like.findMany({
        where: { utilisateurId },
        orderBy: [{ creeLe: 'asc' }, { photoId: 'asc' }],
        select: { photoId: true, creeLe: true, photo: { select: { groupeId: true } } },
      }),
      this.prisma.disponibilite.findMany({
        where: { utilisateurId },
        orderBy: [{ creeLe: 'asc' }, { id: 'asc' }],
        select: { id: true, groupeId: true, debut: true, fin: true, creeLe: true },
      }),
      this.prisma.remboursement.findMany({
        where: { OR: [{ deId: utilisateurId }, { aId: utilisateurId }] },
        orderBy: [{ creeLe: 'asc' }, { id: 'asc' }],
        select: {
          id: true,
          groupeId: true,
          montantCentimes: true,
          devise: true,
          deId: true,
          creeLe: true,
        },
      }),
      this.prisma.elementPersonnel.findMany({
        where: { utilisateurId },
        orderBy: [{ creeLe: 'asc' }, { id: 'asc' }],
        select: { id: true, libelle: true, fait: true, creeLe: true },
      }),
    ]);
    return {
      exporteLe: iso(new Date()),
      compte: {
        id: compte.id,
        email: compte.email,
        emailVerifieLe: compte.emailVerifieLe ? iso(compte.emailVerifieLe) : null,
        pseudo: compte.pseudo,
        prenom: compte.prenom,
        bio: compte.bio,
        centresInteret: compte.centresInteret,
        creeLe: iso(compte.creeLe),
        conditions:
          compte.conditionsVersion !== null && compte.conditionsAccepteesLe
            ? { version: compte.conditionsVersion, accepteesLe: iso(compte.conditionsAccepteesLe) }
            : null,
        connexions: compte.identites.map((i) => ({
          fournisseur: i.fournisseur,
          creeLe: iso(i.creeLe),
        })),
      },
      groupes: adhesions.map(({ role, rejointLe, partiLe, groupe }) => ({
        id: groupe.id,
        nom: groupe.nom,
        paysCode: groupe.paysCode,
        ville: groupe.ville,
        dateDebut: jour(groupe.dateDebut),
        dateFin: jour(groupe.dateFin),
        devise: groupe.devise,
        role,
        rejointLe: iso(rejointLe),
        partiLe: partiLe ? iso(partiLe) : null,
      })),
      depenses: depenses.map((d) => ({
        id: d.id,
        groupeId: d.groupeId,
        titre: d.titre,
        montantCentimes: d.montantCentimes,
        devise: d.devise,
        date: jour(d.date),
        payeeParMoi: d.payeurId === utilisateurId,
        creeeParMoi: d.creeParId === utilisateurId,
        maPartCentimes: d.participations[0]?.partCentimes ?? null,
        creeLe: iso(d.creeLe),
      })),
      messages: messages.map((m) => ({ ...m, creeLe: iso(m.creeLe) })),
      votes: votes.map((v) => ({
        messageId: v.messageId,
        groupeId: v.message.groupeId,
        option: v.option.libelle,
        modifieLe: iso(v.modifieLe),
      })),
      propositions: propositions.map((p) => ({ ...p, creeLe: iso(p.creeLe) })),
      activites: activites.map((a) => ({
        ...a,
        date: a.date.toISOString().slice(0, 10),
        creeLe: iso(a.creeLe),
      })),
      photos: photos.map((p) => ({ ...p, creeLe: iso(p.creeLe) })),
      photosAimees: likes.map((l) => ({
        photoId: l.photoId,
        groupeId: l.photo.groupeId,
        creeLe: iso(l.creeLe),
      })),
      disponibilites: disponibilites.map((d) => ({
        ...d,
        debut: jour(d.debut),
        fin: jour(d.fin),
        creeLe: iso(d.creeLe),
      })),
      remboursements: remboursements.map(({ deId, creeLe, ...r }) => ({
        ...r,
        faitParMoi: deId === utilisateurId,
        creeLe: iso(creeLe),
      })),
      listePersonnelle: listePersonnelle.map((e) => ({ ...e, creeLe: iso(e.creeLe) })),
    };
  }

  /** Écrit le profil si `profilCreeLe` correspond au filtre ; rend le nombre de lignes modifiées. */
  private async ecrire(
    utilisateurId: string,
    { pseudo, prenom, bio }: ProfilValide,
    profilCreeLe: null | { not: null },
  ): Promise<number> {
    try {
      const { count } = await this.prisma.utilisateur.updateMany({
        where: { id: utilisateurId, supprimeLe: null, profilCreeLe },
        data: {
          pseudo,
          pseudoCle: clePseudo(pseudo),
          prenom,
          bio,
          ...(profilCreeLe === null ? { profilCreeLe: new Date() } : {}),
        },
      });
      return count;
    } catch (err) {
      // Pseudo unique sans tenir compte des majuscules (contrainte sur `pseudoCle`).
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        throw new ErreurApi(409, 'PSEUDO_PRIS', 'Ce pseudo est déjà pris, choisis-en un autre.');
      }
      throw err;
    }
  }
}
