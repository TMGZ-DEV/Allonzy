import type { Trajet, TrajetsGroupe } from '@allonzy/shared';

import type { Position } from './geocodeur';
import { type CalculateurItineraire, ErreurItineraire, type Etape } from './itineraire';
import type { ElementLocalise, ServiceCarte } from './service';

/** Requêtes d'itinéraire au plus par lecture : à une par seconde, réponse en quelques secondes. */
export const REQUETES_PAR_LECTURE = 3;
/** Trajets demandés au plus en une requête (OSRM calcule toute une chaîne d'un coup). */
export const TRAJETS_PAR_REQUETE = 20;
/** Durée de vie d'un trajet en cache, calculé ou sans itinéraire (les routes changent peu). */
export const DUREE_CACHE_MS = 7 * 24 * 60 * 60 * 1000;
/** Trajets gardés au plus en mémoire : les plus anciens sortent d'abord. */
export const TAILLE_CACHE = 5000;

const cleTrajet = (a: Position, b: Position) =>
  [a.latitude, a.longitude, b.latitude, b.longitude].map((n) => n.toFixed(5)).join(',');

/** Paire d'activités consécutives dont les deux lieux sont localisés. */
interface Paire {
  indice: number;
  depart: Position;
  arrivee: Position;
}

/**
 * Trajets entre activités consécutives du calendrier d'un groupe (T10.2). L'appartenance est
 * vérifiée par la route. shortcut: cache en mémoire, perdu au redémarrage de l'API (sans
 * migration) ; un trajet n'est alors que recalculé.
 */
export class ServiceTrajets {
  private readonly cache = new Map<string, { etape: Etape | null; expireLe: number }>();

  constructor(
    private readonly carte: ServiceCarte,
    private readonly calculateur: CalculateurItineraire,
    private readonly maintenant: () => number = Date.now,
  ) {}

  async trajets(groupeId: string): Promise<TrajetsGroupe> {
    const activites = await this.carte.activitesLocalisees(groupeId);
    // Paires d'activités consécutives, d'indice i entre l'activité i et la suivante.
    const couples: [ElementLocalise, ElementLocalise][] = activites
      .slice(1)
      .map((arrivee, i) => [activites[i] ?? arrivee, arrivee]);
    const resultats = new Map<number, Etape | null>();
    const aCalculer: Paire[] = [];
    for (const [i, [{ position: depart }, { position: arrivee }]] of couples.entries()) {
      if (!depart || !arrivee) continue;
      if (cleTrajet(depart, depart) === cleTrajet(arrivee, arrivee)) {
        // Même lieu : rien à demander.
        resultats.set(i, { distanceMetres: 0, dureeSecondes: 0, trace: [] });
        continue;
      }
      const enCache = this.lireCache(cleTrajet(depart, arrivee));
      if (enCache === undefined) aCalculer.push({ indice: i, depart, arrivee });
      else resultats.set(i, enCache);
    }
    await this.calculer(aCalculer, resultats);

    const trajets: Trajet[] = [];
    for (const [i, [depart, arrivee]] of couples.entries()) {
      const ids = { depuisId: depart.id, versId: arrivee.id };
      const etape = resultats.get(i);
      if (!depart.position || !arrivee.position) {
        // Lieu pas encore localisé (géocodage lent) : le trajet viendra, comme le marqueur.
        const enAttente = depart.raison === 'en-attente' || arrivee.raison === 'en-attente';
        trajets.push({
          ...ids,
          calcule: false,
          raison: enAttente ? 'en-attente' : 'lieu-manquant',
        });
      } else if (etape === undefined) {
        trajets.push({ ...ids, calcule: false, raison: 'en-attente' });
      } else if (etape === null) {
        trajets.push({ ...ids, calcule: false, raison: 'sans-itineraire' });
      } else {
        trajets.push({ ...ids, calcule: true, ...etape });
      }
    }
    return { trajets };
  }

  /**
   * Regroupe les paires consécutives en chaînes, une requête par chaîne. Une chaîne sans
   * itinéraire est coupée en deux pour isoler le trajet en cause ; les trajets non demandés faute
   * de budget, ou pendant une panne, restent « en attente » (absents de `resultats`).
   */
  private async calculer(paires: Paire[], resultats: Map<number, Etape | null>): Promise<void> {
    const file: Paire[][] = [];
    for (const paire of paires) {
      const derniere = file.at(-1);
      const precedente = derniere?.at(-1);
      if (
        derniere &&
        precedente?.indice === paire.indice - 1 &&
        derniere.length < TRAJETS_PAR_REQUETE
      ) {
        derniere.push(paire);
      } else {
        file.push([paire]);
      }
    }
    for (let budget = REQUETES_PAR_LECTURE; budget > 0; budget -= 1) {
      const chaine = file.shift();
      if (!chaine) return;
      const positions = [...chaine.map((p) => p.depart), ...chaine.slice(-1).map((p) => p.arrivee)];
      let etapes: Etape[] | null;
      try {
        etapes = await this.calculateur.calculer(positions);
      } catch (err) {
        if (err instanceof ErreurItineraire) return;
        throw err;
      }
      if (etapes === null && chaine.length > 1) {
        const milieu = Math.ceil(chaine.length / 2);
        file.unshift(chaine.slice(0, milieu), chaine.slice(milieu));
        continue;
      }
      chaine.forEach((paire, i) => {
        const etape = etapes?.[i] ?? null;
        this.ecrireCache(cleTrajet(paire.depart, paire.arrivee), etape);
        resultats.set(paire.indice, etape);
      });
    }
  }

  /** Étape en cache, null si sans itinéraire, undefined si inconnue ou expirée. */
  private lireCache(cle: string): Etape | null | undefined {
    const entree = this.cache.get(cle);
    if (!entree) return undefined;
    if (entree.expireLe <= this.maintenant()) {
      this.cache.delete(cle);
      return undefined;
    }
    return entree.etape;
  }

  private ecrireCache(cle: string, etape: Etape | null): void {
    this.cache.delete(cle);
    if (this.cache.size >= TAILLE_CACHE) {
      const plusAncienne = this.cache.keys().next().value;
      if (plusAncienne !== undefined) this.cache.delete(plusAncienne);
    }
    this.cache.set(cle, { etape, expireLe: this.maintenant() + DUREE_CACHE_MS });
  }
}
