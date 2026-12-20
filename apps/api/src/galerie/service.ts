import {
  type AjoutPhotoGalerie,
  type DemandeEnvoisGalerie,
  type EnvoisGalerie,
  type Galerie,
  type PhotoGalerie,
  PHOTOS_GALERIE_MAX,
} from '@allonzy/shared';

import type { PrismaClient } from '../base';
import { ErreurApi } from '../erreurs';
import type { StockagePhotos } from '../photos/stockage';

/** Ce que la galerie utilise du stockage : simulé dans les tests. */
export type StockageGalerie = Pick<StockagePhotos, 'preparerEnvoi' | 'validerEnvoi' | 'urlLecture'>;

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
    const photo = await this.prisma.photo.create({
      data: { groupeId, auteurId, cle: valide.cle, type: valide.type, taille: valide.taille },
      select: { id: true, cle: true, creeLe: true },
    });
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
      select: { id: true, cle: true, creeLe: true },
    });
    return { photos: await Promise.all(photos.map((p) => this.versPhoto(stockage, groupeId, p))) };
  }

  private async versPhoto(
    stockage: StockageGalerie,
    groupeId: string,
    photo: { id: string; cle: string; creeLe: Date },
  ): Promise<PhotoGalerie> {
    const { url, expireLe } = await stockage.urlLecture(groupeId, photo.cle);
    return { id: photo.id, creeLe: photo.creeLe.toISOString(), url, expireLe };
  }
}
