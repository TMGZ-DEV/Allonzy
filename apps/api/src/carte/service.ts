import type {
  CarteGroupe,
  ElementSansPosition,
  PointCarte,
  RaisonSansPosition,
  SourceCarte,
} from '@allonzy/shared';

import type { PrismaClient } from '../base';
import { ErreurGeocodage, type Geocodeur, type Position } from './geocodeur';

/**
 * Lieux nouveaux géocodés au plus par requête : à une requête par seconde (Nominatim), la carte
 * répond en quelques secondes ; les suivants sont « en attente » et localisés aux prochains affichages.
 */
export const NOUVEAUX_LIEUX_PAR_REQUETE = 5;
/** Un lieu introuvable est retenté après ce délai (la base d'OpenStreetMap s'enrichit). */
export const DELAI_NOUVEL_ESSAI_MS = 7 * 24 * 60 * 60 * 1000;
const LONGUEUR_CLE_MAX = 300;

/** Clé du cache : code pays et lieu sans différence de casse ni d'espaces (« JP:temple kinkaku-ji »). */
export function cleLieu(paysCode: string, lieu: string): string {
  const texte = lieu.normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase();
  return `${paysCode.toUpperCase()}:${texte}`.slice(0, LONGUEUR_CLE_MAX);
}

interface Element {
  source: SourceCarte;
  id: string;
  titre: string;
  lieu: string | null;
  date: string | null;
  heure: string | null;
  description: string | null;
}

/** Élément avec sa position, ou la raison pour laquelle il n'en a pas. */
export type ElementLocalise = Element &
  ({ position: Position; raison: null } | { position: null; raison: RaisonSansPosition });

/** Résultat du géocodage d'une clé : position, introuvable (null) ou pas encore connu (absent). */
type Resolutions = Map<string, Position | null>;

/** Carte des activités et propositions d'un groupe (T10.1). L'appartenance est vérifiée par la route. */
export class ServiceCarte {
  /** Recherches en cours par clé : deux lectures simultanées ne cherchent pas deux fois le même lieu. */
  private readonly enCours = new Map<string, Promise<Position | null>>();

  constructor(
    private readonly prisma: PrismaClient,
    private readonly geocodeur: Geocodeur,
    private readonly maintenant: () => number = Date.now,
  ) {}

  async carte(groupeId: string): Promise<CarteGroupe> {
    const points: PointCarte[] = [];
    const sansPosition: ElementSansPosition[] = [];
    for (const e of await this.localiser(groupeId, true)) {
      const { position, raison, lieu, ...reste } = e;
      if (position !== null && lieu !== null) {
        points.push({ ...reste, lieu, ...position });
      } else {
        sansPosition.push({
          source: e.source,
          id: e.id,
          titre: e.titre,
          lieu,
          raison: raison ?? 'en-attente',
        });
      }
    }
    return { points, sansPosition };
  }

  /**
   * Activités du calendrier dans l'ordre chronologique, avec leur position ou la raison de son
   * absence (trajets, T10.2). Géocode au passage, comme la carte, les lieux pas encore connus.
   */
  activitesLocalisees(groupeId: string): Promise<ElementLocalise[]> {
    return this.localiser(groupeId, false);
  }

  /** Activités (ordre chronologique) puis, si demandé, propositions (plus récentes d'abord). */
  private async localiser(groupeId: string, avecPropositions: boolean): Promise<ElementLocalise[]> {
    // Le groupe existe : la route vient de vérifier l'adhésion.
    const groupe = await this.prisma.groupe.findUniqueOrThrow({
      where: { id: groupeId },
      select: { paysCode: true },
    });
    const [activites, propositions] = await Promise.all([
      this.prisma.activiteCalendrier.findMany({
        where: { groupeId },
        orderBy: [{ date: 'asc' }, { heure: 'asc' }, { creeLe: 'asc' }, { id: 'asc' }],
        select: { id: true, titre: true, date: true, heure: true, lieu: true, description: true },
      }),
      avecPropositions
        ? this.prisma.propositionActivite.findMany({
            where: { groupeId },
            orderBy: [{ creeLe: 'desc' }, { id: 'desc' }],
            select: { id: true, titre: true, lieu: true, description: true },
          })
        : [],
    ]);
    const elements: Element[] = [
      ...activites.map((a) => ({
        source: 'activite' as const,
        ...a,
        date: a.date.toISOString().slice(0, 10),
      })),
      ...propositions.map((p) => ({
        source: 'proposition' as const,
        ...p,
        date: null,
        heure: null,
      })),
    ];

    const cles = new Map<string, string>();
    for (const { lieu } of elements) {
      // Premier texte rencontré pour une clé : c'est lui qui est cherché.
      const cle = lieu === null ? null : cleLieu(groupe.paysCode, lieu);
      if (cle !== null && lieu !== null && !cles.has(cle)) cles.set(cle, lieu);
    }
    const resolutions = await this.resoudre(cles, groupe.paysCode);

    return elements.map((e) => {
      const resolution = e.lieu === null ? null : resolutions.get(cleLieu(groupe.paysCode, e.lieu));
      if (e.lieu !== null && resolution) return { ...e, position: resolution, raison: null };
      return {
        ...e,
        position: null,
        raison: e.lieu === null ? 'sans-lieu' : resolution === null ? 'introuvable' : 'en-attente',
      };
    });
  }

  /** Lit le cache, puis géocode quelques lieux inconnus ; s'arrête à la première panne du service. */
  private async resoudre(cles: Map<string, string>, paysCode: string): Promise<Resolutions> {
    const resolutions: Resolutions = new Map();
    if (cles.size === 0) return resolutions;
    const enCache = await this.prisma.lieuGeocode.findMany({
      where: { cle: { in: [...cles.keys()] } },
    });
    const limiteEssai = this.maintenant() - DELAI_NOUVEL_ESSAI_MS;
    for (const ligne of enCache) {
      if (ligne.latitude !== null && ligne.longitude !== null) {
        resolutions.set(ligne.cle, { latitude: ligne.latitude, longitude: ligne.longitude });
      } else if (ligne.resoluLe.getTime() > limiteEssai) {
        resolutions.set(ligne.cle, null);
      }
    }

    const aChercher = [...cles].filter(([cle]) => !resolutions.has(cle));
    for (const [cle, lieu] of aChercher.slice(0, NOUVEAUX_LIEUX_PAR_REQUETE)) {
      let position: Position | null;
      try {
        position = await this.chercher(cle, lieu, paysCode);
      } catch (err) {
        if (err instanceof ErreurGeocodage) break;
        throw err;
      }
      resolutions.set(cle, position);
    }
    return resolutions;
  }

  /** Géocode un lieu et met le résultat en cache ; une recherche déjà en cours est partagée. */
  private chercher(cle: string, lieu: string, paysCode: string): Promise<Position | null> {
    const existante = this.enCours.get(cle);
    if (existante) return existante;
    const recherche = (async () => {
      const position = await this.geocodeur.localiser(lieu, paysCode);
      const valeurs = {
        latitude: position?.latitude ?? null,
        longitude: position?.longitude ?? null,
        resoluLe: new Date(this.maintenant()),
      };
      await this.prisma.lieuGeocode.upsert({
        where: { cle },
        create: { cle, ...valeurs },
        update: valeurs,
      });
      return position;
    })().finally(() => {
      this.enCours.delete(cle);
    });
    this.enCours.set(cle, recherche);
    return recherche;
  }
}
