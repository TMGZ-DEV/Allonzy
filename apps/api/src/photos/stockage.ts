// Stockage des photos sur Garage par l'API S3 seule (aucun client propre à Garage).
// Le mobile envoie et lit les fichiers directement sur Garage, par des URL présignées de courte
// durée ; l'API ne voit jamais passer les octets, sauf les premiers, pour vérifier le type réel.
import { randomUUID } from 'node:crypto';

import {
  CopyObjectCommand,
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
  S3ServiceException,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import {
  type DemandeEnvoiPhoto,
  type EnvoiPhoto,
  PHOTO_TAILLE_MAX,
  schemaIdentifiant,
  type TypePhoto,
  type UrlPhoto,
} from '@allonzy/shared';

import type { Config } from '../config';
import { ErreurApi } from '../erreurs';

/** Durée de validité des URL présignées : 5 minutes. */
export const DUREE_URL_SECONDES = 5 * 60;

export interface ConfigStockage {
  endpoint: string;
  urlPublique?: string;
  region: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
}

/** Extrait la configuration du stockage ; `undefined` si les variables S3 ne sont pas définies. */
export function configStockage(config: Config): ConfigStockage | undefined {
  const { S3_ENDPOINT, S3_BUCKET, S3_ACCESS_KEY_ID, S3_SECRET_ACCESS_KEY } = config;
  if (!S3_ENDPOINT || !S3_BUCKET || !S3_ACCESS_KEY_ID || !S3_SECRET_ACCESS_KEY) return undefined;
  return {
    endpoint: S3_ENDPOINT,
    urlPublique: config.S3_URL_PUBLIQUE,
    region: config.S3_REGION,
    bucket: S3_BUCKET,
    accessKeyId: S3_ACCESS_KEY_ID,
    secretAccessKey: S3_SECRET_ACCESS_KEY,
  };
}

const EXTENSIONS: Record<TypePhoto, string> = { 'image/jpeg': 'jpg', 'image/png': 'png' };

// Signatures des formats acceptés (premiers octets du fichier).
const SIGNATURES: Record<TypePhoto, number[]> = {
  'image/jpeg': [0xff, 0xd8, 0xff],
  'image/png': [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a],
};

/** Type réel d'après les premiers octets, `undefined` si ce n'est ni un JPEG ni un PNG. */
export function typeReel(octets: Uint8Array): TypePhoto | undefined {
  return (Object.keys(SIGNATURES) as TypePhoto[]).find((type) =>
    SIGNATURES[type].every((octet, i) => octets[i] === octet),
  );
}

// Envoi déposé sous `envois/`, photo validée copiée sous `groupes/` : l'URL d'envoi, encore valable
// quelques minutes, ne peut donc jamais écraser une photo déjà vérifiée.
const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const FORMAT_CLE = new RegExp(`^(envois|groupes|profils)/(${UUID})/(${UUID}\\.(?:jpg|png))$`);
type Dossier = 'envois' | 'groupes' | 'profils';

const photoInvalide = (message: string) => new ErreurApi(400, 'PHOTO_INVALIDE', message);
const photoIntrouvable = () => new ErreurApi(404, 'NON_TROUVE', 'Photo introuvable.');

function client(cfg: ConfigStockage, endpoint: string): S3Client {
  return new S3Client({
    endpoint,
    region: cfg.region,
    forcePathStyle: true,
    credentials: { accessKeyId: cfg.accessKeyId, secretAccessKey: cfg.secretAccessKey },
    // Pas de somme de contrôle imposée : le mobile envoie le fichier tel quel sur l'URL présignée.
    requestChecksumCalculation: 'WHEN_REQUIRED',
    responseChecksumValidation: 'WHEN_REQUIRED',
  });
}

function statutS3(erreur: unknown): number | undefined {
  return erreur instanceof S3ServiceException ? erreur.$metadata.httpStatusCode : undefined;
}

/** Photo vérifiée et rangée dans le groupe : `cle` est la clé à enregistrer. */
export interface PhotoValidee {
  cle: string;
  type: TypePhoto;
  taille: number;
}

/**
 * Photos d'un groupe, rangées sous `groupes/<groupeId>/`. L'appelant vérifie au préalable que
 * l'utilisateur est membre actif du groupe (`exigerMembre`) : ce module contrôle seulement qu'une clé
 * appartient bien au groupe donné, pour qu'une clé d'un autre groupe ne soit jamais servie.
 */
export class StockagePhotos {
  private readonly interne: S3Client;
  private readonly public: S3Client;

  constructor(private readonly cfg: ConfigStockage) {
    this.interne = client(cfg, cfg.endpoint);
    this.public = client(cfg, cfg.urlPublique ?? cfg.endpoint);
  }

  /** URL d'envoi limitée au type et à la taille annoncés ; le nom du fichier est généré ici. */
  async preparerEnvoi(groupeId: string, demande: DemandeEnvoiPhoto): Promise<EnvoiPhoto> {
    schemaIdentifiant.parse(groupeId);
    const cle = `envois/${groupeId}/${randomUUID()}.${EXTENSIONS[demande.type]}`;
    const commande = new PutObjectCommand({
      Bucket: this.cfg.bucket,
      Key: cle,
      ContentType: demande.type,
      ContentLength: demande.taille,
    });
    // Type et taille signés : Garage refuse un envoi dont les en-têtes diffèrent.
    const url = await getSignedUrl(this.public, commande, {
      expiresIn: DUREE_URL_SECONDES,
      signableHeaders: new Set(['content-type', 'content-length']),
    });
    return { cle, url, expireLe: this.expiration() };
  }

  /**
   * À appeler une fois l'envoi fait : contrôle la taille et le type réel (premiers octets), puis
   * copie la photo sous `groupes/` et efface l'envoi. Un fichier refusé est effacé.
   */
  async validerEnvoi(groupeId: string, cleEnvoi: string): Promise<PhotoValidee> {
    const nom = this.verifierCle(groupeId, cleEnvoi, 'envois');
    const refuser = async (): Promise<never> => {
      await this.effacer(cleEnvoi);
      throw photoInvalide('La photo doit être un JPEG ou un PNG de 10 Mo au plus.');
    };

    // Une seule lecture : les 16 premiers octets, la taille totale (Content-Range) et l'ETag.
    let lecture;
    try {
      lecture = await this.interne.send(
        new GetObjectCommand({ Bucket: this.cfg.bucket, Key: cleEnvoi, Range: 'bytes=0-15' }),
      );
    } catch (erreur) {
      if (statutS3(erreur) === 404) throw photoIntrouvable();
      if (statutS3(erreur) === 416) return refuser(); // fichier vide
      throw erreur;
    }
    const debut = (await lecture.Body?.transformToByteArray()) ?? new Uint8Array();
    const taille = Number(/\/(\d+)$/.exec(lecture.ContentRange ?? '')?.[1] ?? 0);
    const type = typeReel(debut);
    const typeAttendu = nom.endsWith('.png') ? 'image/png' : 'image/jpeg';
    if (taille < 1 || taille > PHOTO_TAILLE_MAX || type !== typeAttendu || !lecture.ETag) {
      return refuser();
    }

    // Copie conditionnée à l'ETag lu : un fichier remplacé entre-temps n'est pas copié.
    const cle = `groupes/${groupeId}/${nom}`;
    try {
      await this.interne.send(
        new CopyObjectCommand({
          Bucket: this.cfg.bucket,
          Key: cle,
          CopySource: `${this.cfg.bucket}/${cleEnvoi}`,
          CopySourceIfMatch: lecture.ETag,
          ContentType: type,
          MetadataDirective: 'REPLACE',
        }),
      );
    } catch (erreur) {
      if (statutS3(erreur) === 412) return refuser();
      throw erreur;
    }
    await this.effacer(cleEnvoi);
    return { cle, type, taille };
  }

  /** URL de lecture de courte durée d'une photo du groupe. */
  async urlLecture(groupeId: string, cle: string): Promise<UrlPhoto> {
    const nom = this.verifierCle(groupeId, cle, 'groupes');
    // Type de réponse imposé par l'API, jamais celui enregistré avec l'objet.
    const commande = new GetObjectCommand({
      Bucket: this.cfg.bucket,
      Key: cle,
      ResponseContentType: nom.endsWith('.png') ? 'image/png' : 'image/jpeg',
    });
    const url = await getSignedUrl(this.public, commande, { expiresIn: DUREE_URL_SECONDES });
    return { url, expireLe: this.expiration() };
  }

  /** Contenu d'origine d'une photo du groupe, lu par l'API pour le téléchargement (T07.5). */
  async lire(groupeId: string, cle: string): Promise<AsyncIterable<Uint8Array>> {
    this.verifierCle(groupeId, cle, 'groupes');
    let lecture;
    try {
      lecture = await this.interne.send(
        new GetObjectCommand({ Bucket: this.cfg.bucket, Key: cle }),
      );
    } catch (erreur) {
      if (statutS3(erreur) === 404) throw photoIntrouvable();
      throw erreur;
    }
    // Sous Node, le corps est un flux lisible, donc itérable.
    if (!lecture.Body) throw photoIntrouvable();
    return lecture.Body as AsyncIterable<Uint8Array>;
  }

  /** Supprime une photo validée du groupe. */
  async supprimer(groupeId: string, cle: string): Promise<void> {
    this.verifierCle(groupeId, cle, 'groupes');
    await this.effacer(cle);
  }

  /**
   * Supprime la photo de profil d'un utilisateur (suppression du compte, T15.7). Les photos de
   * profil sont rangées sous `profils/<utilisateurId>/` : une clé d'un autre compte est refusée.
   */
  async supprimerPhotoProfil(utilisateurId: string, cle: string): Promise<void> {
    this.verifierCle(utilisateurId, cle, 'profils');
    await this.effacer(cle);
  }

  private async effacer(cle: string): Promise<void> {
    await this.interne.send(new DeleteObjectCommand({ Bucket: this.cfg.bucket, Key: cle }));
  }

  /** Vérifie que la clé est du bon dossier et du groupe (ou compte) donné ; renvoie le nom du fichier. */
  private verifierCle(proprietaire: string, cle: string, dossier: Dossier): string {
    const morceaux = FORMAT_CLE.exec(cle);
    if (morceaux?.[1] !== dossier || morceaux[2] !== proprietaire || !morceaux[3]) {
      throw photoIntrouvable();
    }
    return morceaux[3];
  }

  private expiration(): string {
    return new Date(Date.now() + DUREE_URL_SECONDES * 1000).toISOString();
  }
}
