import { createHash, randomBytes } from 'node:crypto';

import { type AdhesionInvitation, CHEMIN_INVITATION, DUREE_INVITATION_MS } from '@allonzy/shared';

import { Prisma, type PrismaClient } from '../base';
import { ErreurApi } from '../erreurs';

/** Empreinte SHA-256 d'un code : seule forme stockée en base. */
export function empreinteCode(code: string): string {
  return createHash('sha256').update(code).digest('hex');
}

const estConflitUnicite = (err: unknown) =>
  err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002';

export interface OptionsInvitations {
  /**
   * Adresse web des liens (ex. https://allonzy.app) : `<urlLiens>/invitation/<code>`.
   * Absente : lien direct vers l'app (`allonzy://invitation/<code>`), sans page de repli.
   */
  urlLiens?: string | undefined;
  /** Horloge (remplaçable dans les tests). */
  maintenant?: () => Date;
}

export class ServiceInvitations {
  private readonly maintenant: () => Date;

  constructor(
    private readonly prisma: PrismaClient,
    private readonly options: OptionsInvitations = {},
  ) {
    this.maintenant = options.maintenant ?? (() => new Date());
  }

  lien(code: string): string {
    const base = this.options.urlLiens?.replace(/\/+$/, '') ?? 'allonzy:/';
    return `${base}${CHEMIN_INVITATION}/${code}`;
  }

  /**
   * Crée un nouveau lien pour le groupe et invalide le précédent. Le code (128 bits aléatoires)
   * n'est renvoyé qu'ici : la base n'en garde que l'empreinte. L'appelant a vérifié le rôle d'admin.
   */
  async generer(groupeId: string, creeParId: string) {
    const code = randomBytes(16).toString('base64url');
    const maintenant = this.maintenant();
    const expireLe = new Date(maintenant.getTime() + DUREE_INVITATION_MS);
    try {
      await this.prisma.$transaction([
        this.prisma.invitation.updateMany({
          where: { groupeId, remplaceLe: null },
          data: { remplaceLe: maintenant },
        }),
        this.prisma.invitation.create({
          data: {
            groupeId,
            creeParId,
            empreinte: empreinteCode(code),
            creeLe: maintenant,
            expireLe,
          },
        }),
      ]);
    } catch (err) {
      // Deux régénérations simultanées : l'index « un lien actif par groupe » refuse la seconde.
      if (estConflitUnicite(err)) {
        throw new ErreurApi(409, 'INVITATION_EN_COURS', 'Un lien vient d’être créé, réessaie.');
      }
      throw err;
    }
    return { code, lien: this.lien(code), expireLe: expireLe.toISOString() };
  }

  /**
   * Fait rejoindre le groupe du code à l'utilisateur connecté. Déjà membre : rien ne change.
   * Ancien membre (parti ou exclu) : refusé. Un code inconnu, expiré ou remplacé est refusé
   * avec un message qui dit pourquoi (le code a 128 bits : distinguer ces cas ne révèle rien).
   */
  async accepter(code: string, utilisateurId: string): Promise<AdhesionInvitation> {
    const invitation = await this.prisma.invitation.findUnique({
      where: { empreinte: empreinteCode(code) },
      select: { groupeId: true, expireLe: true, remplaceLe: true },
    });
    if (!invitation) {
      throw new ErreurApi(404, 'INVITATION_INCONNUE', 'Ce lien d’invitation n’existe pas.');
    }
    if (invitation.remplaceLe) {
      throw new ErreurApi(
        410,
        'INVITATION_REGENEREE',
        'Ce lien d’invitation a été remplacé par un nouveau. Demande le dernier lien à l’administrateur du groupe.',
      );
    }
    if (invitation.expireLe <= this.maintenant()) {
      throw new ErreurApi(
        410,
        'INVITATION_EXPIREE',
        'Ce lien d’invitation a expiré (7 jours). Demande un nouveau lien à l’administrateur du groupe.',
      );
    }
    const { groupeId } = invitation;

    const compte = await this.prisma.utilisateur.findFirst({
      where: { id: utilisateurId, supprimeLe: null },
      select: { id: true },
    });
    if (!compte) throw new ErreurApi(401, 'SESSION_INVALIDE', 'Session expirée, reconnecte-toi.');

    const existant = await this.prisma.membre.findUnique({
      where: { groupeId_utilisateurId: { groupeId, utilisateurId } },
      select: { id: true, partiLe: true },
    });
    if (existant?.partiLe) {
      // Départ ou exclusion : le schéma ne les distingue pas encore. Le plus sûr est de refuser,
      // pour qu'un membre exclu ne revienne pas avec un lien gardé ; l'administrateur le rajoute (#9).
      throw new ErreurApi(
        409,
        'ANCIEN_MEMBRE',
        'Tu as quitté ce groupe : demande à son administrateur de t’y ajouter à nouveau.',
      );
    }
    if (!existant) {
      try {
        await this.prisma.membre.create({ data: { groupeId, utilisateurId } });
      } catch (err) {
        // Deux acceptations simultanées : la seconde trouve l'adhésion déjà créée.
        if (!estConflitUnicite(err)) throw err;
      }
    }
    return { groupeId };
  }
}
