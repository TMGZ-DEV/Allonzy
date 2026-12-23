import {
  type AjoutPhotoGalerie,
  type DemandeEnvoisGalerie,
  type DemandeTelechargement,
  type EnvoisGalerie,
  type Galerie,
  type PhotoGalerie,
  PHOTOS_GALERIE_MAX,
  PHOTOS_GROUPE_MAX,
  type SuppressionPhotos,
  type TriGalerie,
} from '@allonzy/shared';

import { Prisma, type PrismaClient } from '../base';
import { ErreurApi } from '../erreurs';
import { cleMiniature, type StockagePhotos } from '../photos/stockage';
import { ecrireZip, type EntreeZip, tailleZip } from '../photos/zip';

/** Ce que la galerie utilise du stockage : simulé dans les tests. */
export type StockageGalerie = Pick<
  StockagePhotos,
  | 'preparerEnvoi'
  | 'validerEnvoi'
  | 'validerMiniature'
  | 'abandonnerEnvoi'
  | 'urlLecture'
  | 'supprimer'
  | 'lire'
>;

/**
 * Fichier à télécharger (T07.5) : en-têtes connus d'avance, puis contenu écrit morceau par morceau
 * par `envoyer` (qui lève une erreur si une photo n'a pas la taille enregistrée).
 */
export interface Telechargement {
  nom: string;
  type: string;
  taille: number;
  envoyer: (ecrire: (morceau: Uint8Array) => Promise<void>) => Promise<void>;
}

/** Nom d'une photo téléchargée : date d'ajout et rang dans la sélection, extension de la clé. */
function nomFichier(photo: { type: string; creeLe: Date }, rang: number): string {
  const extension = photo.type === 'image/png' ? 'png' : 'jpg';
  const jour = photo.creeLe.toISOString().slice(0, 10);
  return `allonzy-${jour}-${String(rang + 1).padStart(3, '0')}.${extension}`;
}

const TRI_PAR_DEFAUT: TriGalerie = { tri: 'date', ordre: 'desc' };

/** Champs lus pour renvoyer une photo : de l'auteur, seulement l'identifiant et le pseudo (T07.2). */
const champsPhoto = {
  id: true,
  cle: true,
  miniature: true,
  creeLe: true,
  auteur: { select: { id: true, pseudo: true } },
} as const;

interface PhotoLue {
  id: string;
  cle: string;
  miniature: boolean;
  creeLe: Date;
  auteur: { id: string; pseudo: string };
}

const photoIntrouvable = () => new ErreurApi(404, 'NON_TROUVE', 'Photo introuvable.');

const galeriePleine = () =>
  new ErreurApi(
    409,
    'GALERIE_PLEINE',
    `La galerie compte déjà ${String(PHOTOS_GROUPE_MAX)} photos.`,
  );

/** Rappels après un ajout ou une suppression, pour prévenir les autres membres en temps réel. */
export interface EvenementsGalerie {
  surGalerieModifiee?: (groupeId: string) => void;
}

/**
 * Galerie photo d'un groupe (T07.1). L'appartenance au groupe est vérifiée par la route ; le
 * stockage contrôle en plus que chaque clé appartient au groupe donné.
 * Envoi en trois temps : URL présignées (`preparerEnvois`, photo et miniature), dépôt direct sur
 * Garage par le mobile, puis validation de chaque photo et de sa miniature (`ajouter`), qui seule
 * crée la photo en base.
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

  /** Une URL d'envoi par photo annoncée et une pour sa miniature JPEG, dans le même ordre. */
  async preparerEnvois(groupeId: string, { photos }: DemandeEnvoisGalerie): Promise<EnvoisGalerie> {
    const stockage = this.exigerStockage();
    // Pas d'URL d'envoi au-delà de la borne : rien ne peut être déposé pour une galerie pleine.
    const nombre = await this.prisma.photo.count({ where: { groupeId } });
    if (nombre + photos.length > PHOTOS_GROUPE_MAX) throw galeriePleine();
    const envois = await Promise.all(
      photos.map(async ({ type, taille, tailleMiniature }) => ({
        ...(await stockage.preparerEnvoi(groupeId, { type, taille })),
        miniature: await stockage.preparerEnvoi(groupeId, {
          type: 'image/jpeg',
          taille: tailleMiniature,
        }),
      })),
    );
    return { envois };
  }

  /**
   * Valide une photo déposée et sa miniature (type réel, taille), puis l'ajoute à la galerie du
   * groupe. L'une refusée, l'autre est effacée : une photo n'entre jamais sans sa miniature.
   */
  async ajouter(
    groupeId: string,
    auteurId: string,
    { cle, cleMiniature: envoiMiniature }: AjoutPhotoGalerie,
  ): Promise<PhotoGalerie> {
    const stockage = this.exigerStockage();
    let valide;
    try {
      valide = await stockage.validerEnvoi(groupeId, cle);
    } catch (err) {
      await stockage.abandonnerEnvoi(groupeId, envoiMiniature).catch(() => undefined);
      throw err;
    }
    try {
      await stockage.validerMiniature(groupeId, envoiMiniature, valide.cle);
    } catch (err) {
      await stockage.supprimer(groupeId, valide.cle).catch(() => undefined);
      throw err;
    }
    let photo;
    try {
      // Verrou sur la ligne du groupe : deux ajouts simultanés comptent l'un après l'autre.
      photo = await this.prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT 1 FROM "Groupe" WHERE "id" = ${groupeId}::uuid FOR UPDATE`;
        if ((await tx.photo.count({ where: { groupeId } })) >= PHOTOS_GROUPE_MAX) {
          throw galeriePleine();
        }
        return tx.photo.create({
          data: {
            groupeId,
            auteurId,
            cle: valide.cle,
            type: valide.type,
            taille: valide.taille,
            miniature: true,
          },
          select: champsPhoto,
        });
      });
    } catch (err) {
      // Même clé validée deux fois en même temps : le fichier appartient à la première photo.
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        throw new ErreurApi(409, 'PHOTO_DEJA_AJOUTEE', 'Cette photo est déjà dans la galerie.');
      }
      // Photo refusée après la copie : ses fichiers ne sont référencés nulle part, ils sont effacés.
      await stockage.supprimer(groupeId, valide.cle).catch(() => undefined);
      throw err;
    }
    this.evenements.surGalerieModifiee?.(groupeId);
    return this.versPhoto(stockage, groupeId, photo);
  }

  /**
   * Les photos du groupe dans l'ordre demandé (T07.7), avec une URL de lecture courte. Par auteur :
   * pseudo sans tenir compte de la casse (`pseudoCle`, unique), puis les plus récentes d'abord.
   * Avec elles, les photos aimées par le demandeur (T07.8), et seulement les siennes.
   */
  async galerie(
    groupeId: string,
    utilisateurId: string,
    { tri, ordre }: TriGalerie = TRI_PAR_DEFAUT,
  ): Promise<Galerie> {
    const stockage = this.exigerStockage();
    const orderBy: Prisma.PhotoOrderByWithRelationInput[] =
      tri === 'auteur'
        ? [{ auteur: { pseudoCle: ordre } }, { creeLe: 'desc' }, { id: 'desc' }]
        : [{ creeLe: ordre }, { id: ordre }];
    // shortcut: les 500 premières dans l'ordre demandé seulement, en attendant une pagination.
    const [photos, likes] = await Promise.all([
      this.prisma.photo.findMany({
        where: { groupeId },
        orderBy,
        take: PHOTOS_GALERIE_MAX,
        select: champsPhoto,
      }),
      this.prisma.like.findMany({
        where: { utilisateurId, photo: { groupeId } },
        orderBy: [{ creeLe: 'desc' }, { photoId: 'desc' }],
        take: PHOTOS_GALERIE_MAX,
        select: { photo: { select: champsPhoto } },
      }),
    ]);
    const vues = await Promise.all(photos.map((p) => this.versPhoto(stockage, groupeId, p)));
    // Une photo aimée déjà dans la galerie n'est pas signée une seconde fois.
    const dejaVues = new Map(vues.map((p) => [p.id, p]));
    const aimees = await Promise.all(
      likes.map(
        async ({ photo }) =>
          dejaVues.get(photo.id) ?? (await this.versPhoto(stockage, groupeId, photo)),
      ),
    );
    return { photos: vues, aimees };
  }

  /** Aime une photo du groupe (T07.8) ; déjà aimée, elle garde sa date et sa place. */
  async aimer(groupeId: string, utilisateurId: string, photoId: string): Promise<void> {
    const photo = await this.prisma.photo.findFirst({
      where: { id: photoId, groupeId },
      select: { id: true },
    });
    if (!photo) throw photoIntrouvable();
    try {
      await this.prisma.like.createMany({
        data: [{ utilisateurId, photoId }],
        skipDuplicates: true,
      });
    } catch (err) {
      // Photo supprimée entre la lecture et l'écriture.
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2003') {
        throw photoIntrouvable();
      }
      throw err;
    }
  }

  /** Retire son « j'aime » (T07.8) ; sans effet s'il n'y en a pas ou si la photo n'existe plus. */
  async nePlusAimer(groupeId: string, utilisateurId: string, photoId: string): Promise<void> {
    await this.prisma.like.deleteMany({ where: { utilisateurId, photoId, photo: { groupeId } } });
  }

  /**
   * Photos sélectionnées, en qualité d'origine (T07.5) : une seule, le fichier lui-même ;
   * plusieurs, une archive ZIP. Toutes doivent appartenir au groupe, sinon 404.
   */
  async telechargement(groupeId: string, { ids }: DemandeTelechargement): Promise<Telechargement> {
    const stockage = this.exigerStockage();
    const photos = await this.prisma.photo.findMany({
      where: { groupeId, id: { in: ids } },
      orderBy: [{ creeLe: 'desc' }, { id: 'desc' }],
      select: { cle: true, type: true, taille: true, creeLe: true },
    });
    if (photos.length !== ids.length) {
      throw new ErreurApi(404, 'NON_TROUVE', 'Photo introuvable.');
    }
    const entrees: EntreeZip[] = photos.map((photo, rang) => ({
      nom: nomFichier(photo, rang),
      taille: photo.taille,
      date: photo.creeLe,
      contenu: () => stockage.lire(groupeId, photo.cle),
    }));
    const [seule] = photos;
    if (seule && photos.length === 1) {
      return {
        nom: nomFichier(seule, 0),
        type: seule.type,
        taille: seule.taille,
        envoyer: async (ecrire) => {
          let lus = 0;
          for await (const morceau of await stockage.lire(groupeId, seule.cle)) {
            lus += morceau.length;
            if (lus > seule.taille) break;
            await ecrire(morceau);
          }
          if (lus !== seule.taille) throw new Error('Taille de la photo inattendue.');
        },
      };
    }
    return {
      nom: `allonzy-photos-${new Date().toISOString().slice(0, 10)}.zip`,
      type: 'application/zip',
      taille: tailleZip(entrees),
      envoyer: (ecrire) => ecrireZip(entrees, ecrire),
    };
  }

  /**
   * Supprime des photos du groupe (T07.6), toutes ou aucune : chacune doit appartenir au groupe
   * (sinon 404) et avoir été ajoutée par le demandeur, sauf pour l'administrateur (sinon 403).
   * Les lignes sont effacées d'abord (un message avec texte perd sa photo, un message photo sans
   * texte est effacé), puis les
   * fichiers ; `echecs` compte les fichiers restés sur le stockage, à tracer par l'appelant.
   */
  async supprimer(
    groupeId: string,
    demandeur: { utilisateurId: string; admin: boolean },
    { ids }: SuppressionPhotos,
  ): Promise<{ supprimees: number; echecs: number }> {
    // Pas de stockage : rien n'est effacé en base, pour ne pas laisser de fichiers orphelins.
    const stockage = this.exigerStockage();
    const photos = await this.prisma.$transaction(async (tx) => {
      const trouvees = await tx.photo.findMany({
        where: { groupeId, id: { in: ids } },
        select: { id: true, cle: true, auteurId: true },
      });
      if (trouvees.length !== ids.length) {
        throw new ErreurApi(404, 'NON_TROUVE', 'Photo introuvable.');
      }
      if (!demandeur.admin && trouvees.some((p) => p.auteurId !== demandeur.utilisateurId)) {
        throw new ErreurApi(
          403,
          'SUPPRESSION_REFUSEE',
          'Tu ne peux supprimer que tes photos ; l’administrateur peut supprimer toutes celles du groupe.',
        );
      }
      // Message photo sans texte : sans sa photo, il serait vide ; il part avec elle. Un sondage a
      // toujours sa question en `contenu`, il n'est donc jamais visé.
      await tx.message.deleteMany({ where: { groupeId, photoId: { in: ids }, contenu: '' } });
      // Suppression simultanée : seules les photos encore là comptent.
      const { count } = await tx.photo.deleteMany({ where: { groupeId, id: { in: ids } } });
      if (count !== trouvees.length) {
        throw new ErreurApi(404, 'NON_TROUVE', 'Photo introuvable.');
      }
      return trouvees;
    });
    this.evenements.surGalerieModifiee?.(groupeId);
    const resultats = await Promise.allSettled(
      // shortcut: 100 photos au plus, soit 200 effacements simultanés sur Garage, sans file d'attente.
      photos.map((p) => stockage.supprimer(groupeId, p.cle)),
    );
    return {
      supprimees: photos.length,
      echecs: resultats.filter((r) => r.status === 'rejected').length,
    };
  }

  private async versPhoto(
    stockage: StockageGalerie,
    groupeId: string,
    photo: PhotoLue,
  ): Promise<PhotoGalerie> {
    const { url, expireLe } = await stockage.urlLecture(groupeId, photo.cle);
    // Photo ajoutée avant T07.10 : pas de miniature, la grille affiche la photo elle-même.
    const miniature = photo.miniature
      ? await stockage.urlLecture(groupeId, cleMiniature(photo.cle))
      : { url, expireLe };
    return {
      id: photo.id,
      miniature,
      creeLe: photo.creeLe.toISOString(),
      auteur: { utilisateurId: photo.auteur.id, pseudo: photo.auteur.pseudo },
      url,
      expireLe,
    };
  }
}
