// Stockage des photos sur Garage par l'API S3 seule (aucun client propre à Garage).
// Le mobile envoie et lit les fichiers directement sur Garage, par des URL présignées de courte
// durée ; l'API ne voit jamais passer les octets, sauf les premiers, pour vérifier le type réel.
import { randomUUID } from 'node:crypto';

import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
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

const FORMAT_CLE = /^groupes\/([0-9a-f-]{36})\/[0-9a-f-]{36}\.(jpg|png)$/;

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

function estIntrouvable(erreur: unknown): boolean {
  return erreur instanceof S3ServiceException && erreur.$metadata.httpStatusCode === 404;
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
    const cle = `groupes/${groupeId}/${randomUUID()}.${EXTENSIONS[demande.type]}`;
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
   * À appeler une fois l'envoi fait, avant d'enregistrer la photo : contrôle la taille et le type
   * réel (premiers octets). Un fichier refusé est supprimé du bucket.
   */
  async verifierEnvoi(groupeId: string, cle: string): Promise<{ type: TypePhoto; taille: number }> {
    this.verifierCle(groupeId, cle);
    let taille: number;
    let debut: Uint8Array;
    try {
      const tete = await this.interne.send(
        new HeadObjectCommand({ Bucket: this.cfg.bucket, Key: cle }),
      );
      taille = tete.ContentLength ?? 0;
      const lecture = await this.interne.send(
        new GetObjectCommand({ Bucket: this.cfg.bucket, Key: cle, Range: 'bytes=0-15' }),
      );
      debut = (await lecture.Body?.transformToByteArray()) ?? new Uint8Array();
    } catch (erreur) {
      if (estIntrouvable(erreur)) throw photoIntrouvable();
      throw erreur;
    }

    const type = typeReel(debut);
    const extensionAttendue = cle.endsWith('.png') ? 'image/png' : 'image/jpeg';
    if (taille < 1 || taille > PHOTO_TAILLE_MAX || type !== extensionAttendue) {
      await this.supprimer(groupeId, cle);
      throw photoInvalide('La photo doit être un JPEG ou un PNG de 5 Mo au plus.');
    }
    return { type, taille };
  }

  /** URL de lecture de courte durée d'une photo du groupe. */
  async urlLecture(groupeId: string, cle: string): Promise<UrlPhoto> {
    this.verifierCle(groupeId, cle);
    const commande = new GetObjectCommand({ Bucket: this.cfg.bucket, Key: cle });
    const url = await getSignedUrl(this.public, commande, { expiresIn: DUREE_URL_SECONDES });
    return { url, expireLe: this.expiration() };
  }

  async supprimer(groupeId: string, cle: string): Promise<void> {
    this.verifierCle(groupeId, cle);
    await this.interne.send(new DeleteObjectCommand({ Bucket: this.cfg.bucket, Key: cle }));
  }

  private verifierCle(groupeId: string, cle: string): void {
    if (FORMAT_CLE.exec(cle)?.[1] !== groupeId) throw photoIntrouvable();
  }

  private expiration(): string {
    return new Date(Date.now() + DUREE_URL_SECONDES * 1000).toISOString();
  }
}
