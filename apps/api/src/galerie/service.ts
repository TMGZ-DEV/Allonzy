import {
  type AjoutPhotoGalerie,
  type DemandeEnvoisGalerie,
  type EnvoisGalerie,
  type Galerie,
  type PhotoGalerie,
  PHOTOS_GALERIE_MAX,
  PHOTOS_GROUPE_MAX,
} from '@allonzy/shared';

import { Prisma, type PrismaClient } from '../base';
import { ErreurApi } from '../erreurs';
import type { StockagePhotos } from '../photos/stockage';

/** Ce que la galerie utilise du stockage : simulé dans les tests. */
export type StockageGalerie = Pick<
  StockagePhotos,
  'preparerEnvoi' | 'validerEnvoi' | 'urlLecture' | 'supprimer'
>;

/** Champs lus pour renvoyer une photo : de l'auteur, seulement l'identifiant et le pseudo (T07.2). */
const champsPhoto = {
  id: true,
  cle: true,
  creeLe: true,
  auteur: { select: { id: true, pseudo: true } },
} as const;

interface PhotoLue {
  id: string;
  cle: string;
  creeLe: Date;
  auteur: { id: string; pseudo: string };
}

const galeriePleine = () =>
  new ErreurApi(
    409,
    'GALERIE_PLEINE',
    `La galerie compte déjà ${String(PHOTOS_GROUPE_MAX)} photos.`,
  );

/** Rappels après un ajout, pour prévenir les autres membres en temps réel. */
export interface EvenementsGalerie {
  surGalerieModifiee?: (groupeId: string) => void;
}

/**
 * Galerie photo d'un groupe (T07.1). L'appartenance au groupe est vérifiée par la route ; le
 * stockage contrôle en plus que chaque clé appartient au groupe donné.
 * Envoi en trois temps : URL présignées (`preparerEnvois`), dépôt direct sur Garage par le mobile,
 * puis validation de chaque fichier (`ajouter`), qui seule crée la photo en base.
 */
export class ServiceGalerie {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly stockage: StockageGalerie | undefined,
    private readonly evenements: EvenementsGalerie = {},
  ) {}

  private exigerStockage(): StockageGalerie {
    if (!this.stockage) {
      throw new ErreurApi(
        503,
        'STOCKAGE_INDISPONIBLE',
        'Les photos sont indisponibles pour le moment.',
      );
    }
    return this.stockage;
  }

  /** Une URL d'envoi par photo annoncée, dans le même ordre. */
  async preparerEnvois(groupeId: string, { photos }: DemandeEnvoisGalerie): Promise<EnvoisGalerie> {
    const stockage = this.exigerStockage();
    // Pas d'URL d'envoi au-delà de la borne : rien ne peut être déposé pour une galerie pleine.
    const nombre = await this.prisma.photo.count({ where: { groupeId } });
    if (nombre + photos.length > PHOTOS_GROUPE_MAX) throw galeriePleine();
    const envois = await Promise.all(photos.map((p) => stockage.preparerEnvoi(groupeId, p)));
    return { envois };
  }

  /** Valide un fichier déposé (type réel, taille) et l'ajoute à la galerie du groupe. */
  async ajouter(
    groupeId: string,
    auteurId: string,
    { cle }: AjoutPhotoGalerie,
  ): Promise<PhotoGalerie> {
    const stockage = this.exigerStockage();
    const valide = await stockage.validerEnvoi(groupeId, cle);
    let photo;
    try {
      // Verrou sur la ligne du groupe : deux ajouts simultanés comptent l'un après l'autre.
      photo = await this.prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT 1 FROM "Groupe" WHERE "id" = ${groupeId}::uuid FOR UPDATE`;
        if ((await tx.photo.count({ where: { groupeId } })) >= PHOTOS_GROUPE_MAX) {
          throw galeriePleine();
        }
        return tx.photo.create({
          data: { groupeId, auteurId, cle: valide.cle, type: valide.type, taille: valide.taille },
          select: champsPhoto,
        });
      });
    } catch (err) {
      // Même clé validée deux fois en même temps : le fichier appartient à la première photo.
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        throw new ErreurApi(409, 'PHOTO_DEJA_AJOUTEE', 'Cette photo est déjà dans la galerie.');
      }
      // Photo refusée après la copie : le fichier n'est référencé nulle part, il est effacé.
      await stockage.supprimer(groupeId, valide.cle).catch(() => undefined);
      throw err;
    }
    this.evenements.surGalerieModifiee?.(groupeId);
    return this.versPhoto(stockage, groupeId, photo);
  }

  /** Les photos du groupe, de la plus récente à la plus ancienne, avec une URL de lecture courte. */
  async galerie(groupeId: string): Promise<Galerie> {
    const stockage = this.exigerStockage();
    // shortcut: les 500 plus récentes seulement, en attendant une pagination (tri des photos, T07.7).
    const photos = await this.prisma.photo.findMany({
      where: { groupeId },
      orderBy: [{ creeLe: 'desc' }, { id: 'desc' }],
      take: PHOTOS_GALERIE_MAX,
      select: champsPhoto,
    });
    return { photos: await Promise.all(photos.map((p) => this.versPhoto(stockage, groupeId, p))) };
  }

  private async versPhoto(
    stockage: StockageGalerie,
    groupeId: string,
    photo: PhotoLue,
  ): Promise<PhotoGalerie> {
    const { url, expireLe } = await stockage.urlLecture(groupeId, photo.cle);
    return {
      id: photo.id,
      creeLe: photo.creeLe.toISOString(),
      auteur: { utilisateurId: photo.auteur.id, pseudo: photo.auteur.pseudo },
      url,
      expireLe,
    };
  }
}
