// Tests de la carte des activités d'un groupe (T10.1) sur la base de test (voir test/base-de-test.ts),
// avec un géocodeur simulé : aucune requête vers Nominatim.
import { randomUUID } from 'node:crypto';

import type { CarteGroupe, LieuTrouve, TrajetsGroupe } from '@allonzy/shared';
import type { Express } from 'express';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { creerApplication } from '../application';
import { JetonsAcces } from '../auth/jetons';
import { type PrismaClient, RoleMembre } from '../base';
import type { CorpsErreur } from '../erreurs';
import { creerJournal } from '../journal';
import { preparerBaseDeTest, urlDeTest } from '../test/base-de-test';
import { ErreurGeocodage, type Geocodeur, type Position } from './geocodeur';
import { type CalculateurItineraire, ErreurItineraire, type Etape } from './itineraire';
import { routesCarte } from './routes';
import {
  cleLieu,
  DELAI_NOUVEL_ESSAI_MS,
  NOUVEAUX_LIEUX_PAR_REQUETE,
  ServiceCarte,
} from './service';
import { REQUETES_PAR_LECTURE, ServiceTrajets } from './trajets';

const url = urlDeTest();
const SECRET = 'secret-de-test-'.padEnd(48, 'x');
const code = (res: { body: unknown }) => (res.body as CorpsErreur).erreur.code;

describe('cleLieu', () => {
  it('ignore la casse et les espaces superflus, distingue les pays', () => {
    expect(cleLieu('jp', '  Temple   KINKAKU-ji ')).toBe('JP:temple kinkaku-ji');
    expect(cleLieu('FR', 'Temple Kinkaku-ji')).not.toBe(cleLieu('JP', 'Temple Kinkaku-ji'));
  });
});

/** Géocodeur simulé : positions connues par lieu, panne réglable, appels comptés. */
class GeocodeurSimule implements Geocodeur {
  positions = new Map<string, Position>();
  appels: string[] = [];
  enPanne = false;
  /** Durée d'une recherche, pour simuler des lectures simultanées. */
  delaiMs = 0;

  async localiser(lieu: string, paysCode: string): Promise<Position | null> {
    this.appels.push(`${paysCode}:${lieu}`);
    if (this.delaiMs > 0) await new Promise((resoudre) => setTimeout(resoudre, this.delaiMs));
    if (this.enPanne) throw new ErreurGeocodage('panne simulée');
    return this.positions.get(lieu) ?? null;
  }

  chercher(recherche: string, paysCode: string): Promise<LieuTrouve[]> {
    this.appels.push(`${paysCode}:${recherche}`);
    if (this.enPanne) return Promise.reject(new ErreurGeocodage('panne simulée'));
    const position = this.positions.get(recherche);
    return Promise.resolve(
      position ? [{ libelle: recherche, position, emprise: [position, position] }] : [],
    );
  }

  adresse({ latitude, longitude }: Position): Promise<string | null> {
    if (this.enPanne) return Promise.reject(new ErreurGeocodage('panne simulée'));
    return Promise.resolve(`${String(latitude)} ; ${String(longitude)}`);
  }
}

/**
 * Itinéraire simulé : distance « à vol d'oiseau » en degrés × 100 km, 1 km par minute ; une paire
 * dont l'arrivée est dans `sansRoute` (latitude) n'est pas reliée. Les chaînes demandées sont notées.
 */
class ItineraireSimule implements CalculateurItineraire {
  appels: Position[][] = [];
  sansRoute = new Set<number>();
  enPanne = false;

  calculer(positions: Position[]): Promise<Etape[] | null> {
    this.appels.push(positions);
    if (this.enPanne) return Promise.reject(new ErreurItineraire('panne simulée'));
    if (positions.slice(1).some((p) => this.sansRoute.has(p.latitude)))
      return Promise.resolve(null);
    return Promise.resolve(
      positions.slice(1).map((b, i) => {
        const a = positions[i] ?? b;
        const km = Math.round(Math.hypot(b.latitude - a.latitude, b.longitude - a.longitude) * 100);
        return {
          distanceMetres: km * 1000,
          dureeSecondes: km * 60,
          trace: [
            [a.latitude, a.longitude],
            [b.latitude, b.longitude],
          ],
        };
      }),
    );
  }
}

describe.skipIf(!url)('carte des activités d’un groupe (allonzy_test)', () => {
  let prisma: PrismaClient;
  let app: Express;
  const jetonsAcces = new JetonsAcces(SECRET);
  const geocodeur = new GeocodeurSimule();
  const calculateur = new ItineraireSimule();
  let horloge = Date.now();
  const prefixe = `carte-${randomUUID().slice(0, 8)}`;
  const groupeIds: string[] = [];
  let compteur = 0;

  beforeAll(() => {
    prisma = preparerBaseDeTest(url);
    app = creerApplication(creerJournal({ LOG_LEVEL: 'silent' }), (api) => {
      const service = new ServiceCarte(prisma, geocodeur, () => horloge);
      api.use(routesCarte(service, new ServiceTrajets(service, calculateur), prisma, jetonsAcces));
    });
  }, 60_000);

  beforeEach(() => {
    geocodeur.positions.clear();
    geocodeur.appels = [];
    geocodeur.enPanne = false;
    geocodeur.delaiMs = 0;
    calculateur.appels = [];
    calculateur.sansRoute.clear();
    calculateur.enPanne = false;
  });

  afterAll(async () => {
    await prisma.groupe.deleteMany({ where: { id: { in: groupeIds } } });
    await prisma.utilisateur.deleteMany({ where: { pseudoCle: { startsWith: prefixe } } });
    await prisma.lieuGeocode.deleteMany({ where: { cle: { contains: prefixe } } });
    await prisma.$disconnect();
  });

  /** Lieu propre à ce passage des tests : le cache, commun à tous, ne le connaît pas encore. */
  const lieu = (nom: string) => `${nom} ${prefixe}`;

  async function utilisateur() {
    compteur += 1;
    const pseudo = `${prefixe}-U${String(compteur)}`;
    const u = await prisma.utilisateur.create({
      data: { pseudo, pseudoCle: pseudo.toLowerCase(), profilCreeLe: new Date() },
      select: { id: true },
    });
    return { id: u.id, jeton: await jetonsAcces.signer(u.id) };
  }

  /** Groupe au Japon dont le premier compte est administrateur ; `partis` ont quitté le groupe. */
  async function groupe(membres: { id: string }[], partis: { id: string }[] = []) {
    const g = await prisma.groupe.create({
      data: {
        nom: 'Voyage test',
        paysCode: 'JP',
        devise: 'EUR',
        dateDebut: new Date('2027-04-01'),
        dateFin: new Date('2027-04-10'),
        membres: {
          create: [
            ...membres.map((m, i) => ({
              utilisateurId: m.id,
              role: i === 0 ? RoleMembre.ADMIN : RoleMembre.MEMBRE,
            })),
            ...partis.map((m) => ({
              utilisateurId: m.id,
              rejointLe: new Date('2026-01-01'),
              partiLe: new Date('2026-02-01'),
            })),
          ],
        },
      },
      select: { id: true },
    });
    groupeIds.push(g.id);
    return g.id;
  }

  const activite = (groupeId: string, auteurId: string, titre: string, champs: object = {}) =>
    prisma.activiteCalendrier.create({
      data: { groupeId, auteurId, titre, date: new Date('2027-04-03'), heure: '10:00', ...champs },
      select: { id: true },
    });

  const proposition = (groupeId: string, auteurId: string, titre: string, champs: object = {}) =>
    prisma.propositionActivite.create({
      data: { groupeId, auteurId, titre, ...champs },
      select: { id: true },
    });

  const lire = (jeton: string, groupeId: string) =>
    request(app).get(`/api/v1/groupes/${groupeId}/carte`).set('Authorization', `Bearer ${jeton}`);
  const carte = async (jeton: string, groupeId: string) =>
    (await lire(jeton, groupeId).expect(200)).body as CarteGroupe;

  it('place les activités et propositions localisées, et signale les autres sans rien bloquer', async () => {
    const a = await utilisateur();
    const g = await groupe([a]);
    geocodeur.positions.set(lieu('Kinkaku-ji'), { latitude: 35.0394, longitude: 135.7292 });
    geocodeur.positions.set(lieu('Fushimi Inari'), { latitude: 34.9671, longitude: 135.7727 });
    const temple = await activite(g, a.id, 'Temple', {
      lieu: lieu('Kinkaku-ji'),
      description: 'Pavillon d’or',
      heure: '14:30',
    });
    const repas = await activite(g, a.id, 'Repas', { date: new Date('2027-04-02') });
    const perdu = await activite(g, a.id, 'Perdu', { lieu: lieu('Lieu imaginaire') });
    const inari = await proposition(g, a.id, 'Inari', { lieu: lieu('Fushimi Inari') });

    const resultat = await carte(a.jeton, g);

    expect(resultat.points).toEqual([
      {
        source: 'activite',
        id: temple.id,
        titre: 'Temple',
        lieu: lieu('Kinkaku-ji'),
        date: '2027-04-03',
        heure: '14:30',
        description: 'Pavillon d’or',
        latitude: 35.0394,
        longitude: 135.7292,
      },
      {
        source: 'proposition',
        id: inari.id,
        titre: 'Inari',
        lieu: lieu('Fushimi Inari'),
        date: null,
        heure: null,
        description: null,
        latitude: 34.9671,
        longitude: 135.7727,
      },
    ]);
    expect(resultat.sansPosition).toEqual([
      { source: 'activite', id: repas.id, titre: 'Repas', lieu: null, raison: 'sans-lieu' },
      {
        source: 'activite',
        id: perdu.id,
        titre: 'Perdu',
        lieu: lieu('Lieu imaginaire'),
        raison: 'introuvable',
      },
    ]);
    // Le pays du groupe oriente la recherche.
    expect(geocodeur.appels).toContain(`JP:${lieu('Kinkaku-ji')}`);
  });

  it('place le point choisi sur la carte sans chercher le lieu', async () => {
    const a = await utilisateur();
    const g = await groupe([a]);
    const point = { latitude: 35.1, longitude: 135.2 };
    await activite(g, a.id, 'Bain', { lieu: lieu('Chez Paul'), ...point });
    await proposition(g, a.id, 'Repas', { lieu: lieu('Chez Paul'), ...point, longitude: 0 });
    const resultat = await carte(a.jeton, g);
    expect(resultat.points).toMatchObject([point, { ...point, longitude: 0 }]);
    expect(resultat.points[0]).not.toHaveProperty('choisie');
    expect(geocodeur.appels).toEqual([]);
  });

  describe('choix d’un lieu (US21)', () => {
    const demander = (jeton: string, groupeId: string, suite: string, requete: object) =>
      request(app)
        .get(`/api/v1/groupes/${groupeId}/${suite}`)
        .query(requete)
        .set('Authorization', `Bearer ${jeton}`);

    it('cherche dans le pays du groupe, et donne l’adresse d’un point', async () => {
      const a = await utilisateur();
      const g = await groupe([a]);
      const position = { latitude: 35.0394, longitude: 135.7292 };
      geocodeur.positions.set('Temple', position);
      const trouves = await demander(a.jeton, g, 'lieux', { recherche: ' Temple ' }).expect(200);
      expect(trouves.body).toEqual({
        lieux: [{ libelle: 'Temple', position, emprise: [position, position] }],
      });
      // La même recherche, même écrite autrement, ne repart pas vers le service.
      await demander(a.jeton, g, 'lieux', { recherche: 'temple' }).expect(200);
      expect(geocodeur.appels).toEqual(['JP:Temple']);
      const adresse = await demander(a.jeton, g, 'lieux/adresse', {
        latitude: '-35.5',
        longitude: '0',
      }).expect(200);
      expect(adresse.body).toEqual({ libelle: '-35.5 ; 0' });
    });

    it('est réservé aux membres actifs', async () => {
      const [a, parti, autre] = [await utilisateur(), await utilisateur(), await utilisateur()];
      const g = await groupe([a], [parti]);
      for (const { jeton } of [parti, autre]) {
        await demander(jeton, g, 'lieux', { recherche: 'Temple' }).expect(403);
        await demander(jeton, g, 'lieux/adresse', { latitude: 1, longitude: 1 }).expect(403);
      }
      await request(app).get(`/api/v1/groupes/${g}/lieux?recherche=Temple`).expect(401);
      expect(geocodeur.appels).toEqual([]);
    });

    it('limite les choix par compte, sans fermer la carte', async () => {
      const a = await utilisateur();
      const g = await groupe([a]);
      const bornee = creerApplication(creerJournal({ LOG_LEVEL: 'silent' }), (api) => {
        const service = new ServiceCarte(prisma, geocodeur);
        const trajets = new ServiceTrajets(service, calculateur);
        api.use(routesCarte(service, trajets, prisma, jetonsAcces, 50, 1));
      });
      const statut = async (suite: string) =>
        (
          await request(bornee)
            .get(`/api/v1/groupes/${g}/${suite}`)
            .set('Authorization', `Bearer ${a.jeton}`)
        ).status;
      expect(await statut('lieux?recherche=Temple')).toBe(200);
      expect(await statut('lieux?recherche=Temple')).toBe(429);
      expect(await statut('carte')).toBe(200);
    });

    it('refuse une recherche ou un point invalide', async () => {
      const a = await utilisateur();
      const g = await groupe([a]);
      for (const requete of [{}, { recherche: ' ' }, { recherche: 'a'.repeat(121) }]) {
        await demander(a.jeton, g, 'lieux', requete).expect(400);
      }
      for (const requete of [
        { latitude: '1' },
        { latitude: '', longitude: '1' },
        { latitude: '91', longitude: '1' },
        { latitude: '1', longitude: '181' },
        { latitude: '1e1', longitude: '1' },
      ]) {
        await demander(a.jeton, g, 'lieux/adresse', requete).expect(400);
      }
    });

    it('dit que la recherche ne répond pas quand le service est en panne', async () => {
      const a = await utilisateur();
      const g = await groupe([a]);
      geocodeur.enPanne = true;
      const lieux = await demander(a.jeton, g, 'lieux', { recherche: 'Panne' }).expect(503);
      expect(code(lieux)).toBe('RECHERCHE_LIEU_INDISPONIBLE');
      await demander(a.jeton, g, 'lieux/adresse', { latitude: 1, longitude: 1 }).expect(503);
    });
  });

  it('garde chaque lieu en cache : un même lieu, même écrit autrement, n’est cherché qu’une fois', async () => {
    const a = await utilisateur();
    const g = await groupe([a]);
    geocodeur.positions.set(lieu('Nara'), { latitude: 34.685, longitude: 135.805 });
    // Les activités sont lues avant les propositions : le texte de l'activité est celui cherché.
    await proposition(g, a.id, 'Parc', { lieu: `  ${lieu('NARA').toUpperCase()} ` });
    await activite(g, a.id, 'Cerfs', { lieu: lieu('Nara') });

    expect((await carte(a.jeton, g)).points).toHaveLength(2);
    expect(geocodeur.appels).toHaveLength(1);

    geocodeur.positions.clear();
    expect((await carte(a.jeton, g)).points).toHaveLength(2);
    expect(geocodeur.appels).toHaveLength(1);
  });

  it('partage la recherche d’un lieu entre deux lectures simultanées', async () => {
    const a = await utilisateur();
    const b = await utilisateur();
    const g = await groupe([a, b]);
    geocodeur.positions.set(lieu('Himeji'), { latitude: 34.839, longitude: 134.694 });
    geocodeur.delaiMs = 200;
    await activite(g, a.id, 'Château blanc', { lieu: lieu('Himeji') });

    const [pourA, pourB] = await Promise.all([carte(a.jeton, g), carte(b.jeton, g)]);
    expect(pourA.points).toHaveLength(1);
    expect(pourB.points).toHaveLength(1);
    expect(geocodeur.appels).toHaveLength(1);
  });

  it('met en attente, sans les mettre en cache, les lieux non localisés pendant une panne', async () => {
    const a = await utilisateur();
    const g = await groupe([a]);
    await activite(g, a.id, 'Château', { lieu: lieu('Château d’Osaka') });
    geocodeur.enPanne = true;

    expect((await carte(a.jeton, g)).sansPosition).toMatchObject([{ raison: 'en-attente' }]);

    geocodeur.enPanne = false;
    geocodeur.positions.set(lieu('Château d’Osaka'), { latitude: 34.687, longitude: 135.526 });
    expect((await carte(a.jeton, g)).points).toMatchObject([{ titre: 'Château' }]);
  });

  it('ne cherche que quelques lieux nouveaux par affichage ; les suivants attendent le prochain', async () => {
    const a = await utilisateur();
    const g = await groupe([a]);
    const total = NOUVEAUX_LIEUX_PAR_REQUETE + 2;
    for (let i = 0; i < total; i += 1) {
      const nom = lieu(`Étape ${String(i)}`);
      geocodeur.positions.set(nom, { latitude: 35 + i / 100, longitude: 135 });
      await proposition(g, a.id, `Étape ${String(i)}`, { lieu: nom });
    }

    const premiere = await carte(a.jeton, g);
    expect(premiere.points).toHaveLength(NOUVEAUX_LIEUX_PAR_REQUETE);
    expect(premiere.sansPosition.map((e) => e.raison)).toEqual(['en-attente', 'en-attente']);

    expect((await carte(a.jeton, g)).points).toHaveLength(total);
    expect(geocodeur.appels).toHaveLength(total);
  });

  it('retente un lieu introuvable après quelques jours', async () => {
    const a = await utilisateur();
    const g = await groupe([a]);
    await activite(g, a.id, 'Nouveau café', { lieu: lieu('Café tout neuf') });
    expect((await carte(a.jeton, g)).sansPosition).toMatchObject([{ raison: 'introuvable' }]);

    geocodeur.positions.set(lieu('Café tout neuf'), { latitude: 35.01, longitude: 135.76 });
    expect((await carte(a.jeton, g)).sansPosition).toMatchObject([{ raison: 'introuvable' }]);

    horloge += DELAI_NOUVEL_ESSAI_MS + 1000;
    try {
      expect((await carte(a.jeton, g)).points).toMatchObject([{ titre: 'Nouveau café' }]);
    } finally {
      horloge = Date.now();
    }
  });

  it('est réservée aux membres actifs du groupe', async () => {
    const a = await utilisateur();
    const intrus = await utilisateur();
    const parti = await utilisateur();
    const g = await groupe([a], [parti]);
    await activite(g, a.id, 'Secret', { lieu: lieu('Adresse privée') });

    expect(code(await lire(intrus.jeton, g))).toBe('ACCES_REFUSE');
    expect(code(await lire(parti.jeton, g))).toBe('ACCES_REFUSE');
    expect((await request(app).get(`/api/v1/groupes/${g}/carte`)).status).toBe(401);
    expect(code(await lire(a.jeton, 'pas-un-uuid'))).toBe('ENTREE_INVALIDE');
    expect(geocodeur.appels).toEqual([]);
  });
  const lireTrajets = (jeton: string, groupeId: string) =>
    request(app).get(`/api/v1/groupes/${groupeId}/trajets`).set('Authorization', `Bearer ${jeton}`);
  const trajets = async (jeton: string, groupeId: string) =>
    ((await lireTrajets(jeton, groupeId).expect(200)).body as TrajetsGroupe).trajets;

  it('calcule en une requête les trajets entre activités consécutives, dans l’ordre du calendrier', async () => {
    const a = await utilisateur();
    const g = await groupe([a]);
    geocodeur.positions.set(lieu('Kyoto trajets'), { latitude: 35, longitude: 135.7 });
    geocodeur.positions.set(lieu('Nara trajets'), { latitude: 34.7, longitude: 135.8 });
    geocodeur.positions.set(lieu('Osaka trajets'), { latitude: 34.7, longitude: 135.5 });
    const osaka = await activite(g, a.id, 'Osaka', {
      lieu: lieu('Osaka trajets'),
      date: new Date('2027-04-05'),
    });
    const kyoto = await activite(g, a.id, 'Kyoto', { lieu: lieu('Kyoto trajets'), heure: '09:00' });
    const nara = await activite(g, a.id, 'Nara', { lieu: lieu('Nara trajets'), heure: '15:00' });
    // Une proposition n'est pas au calendrier : pas de trajet.
    await proposition(g, a.id, 'Idée', { lieu: lieu('Kyoto trajets') });

    const resultat = await trajets(a.jeton, g);

    expect(resultat).toEqual([
      {
        depuisId: kyoto.id,
        versId: nara.id,
        calcule: true,
        distanceMetres: 32000,
        dureeSecondes: 1920,
        trace: [
          [35, 135.7],
          [34.7, 135.8],
        ],
      },
      expect.objectContaining({
        depuisId: nara.id,
        versId: osaka.id,
        calcule: true,
        distanceMetres: 30000,
      }),
    ]);
    expect(calculateur.appels).toHaveLength(1);

    // Deuxième lecture : tout vient du cache.
    await trajets(a.jeton, g);
    expect(calculateur.appels).toHaveLength(1);
  });

  it('explique les trajets non calculés : lieu manquant, sans itinéraire, panne', async () => {
    const a = await utilisateur();
    const g = await groupe([a]);
    geocodeur.positions.set(lieu('Tokyo trajets'), { latitude: 35.68, longitude: 139.76 });
    geocodeur.positions.set(lieu('Kyoto trajets'), { latitude: 35.01, longitude: 135.76 });
    geocodeur.positions.set(lieu('Okinawa trajets'), { latitude: 26.21, longitude: 127.68 });
    await activite(g, a.id, 'Tokyo', { lieu: lieu('Tokyo trajets'), heure: '08:00' });
    await activite(g, a.id, 'Kyoto', { lieu: lieu('Kyoto trajets'), heure: '12:00' });
    await activite(g, a.id, 'Okinawa', { lieu: lieu('Okinawa trajets'), heure: '14:00' });
    await activite(g, a.id, 'Quelque part', { heure: '18:00' });
    calculateur.sansRoute.add(26.21);

    calculateur.enPanne = true;
    expect((await trajets(a.jeton, g)).map((t) => (t.calcule ? 'calcule' : t.raison))).toEqual([
      'en-attente',
      'en-attente',
      'lieu-manquant',
    ]);

    calculateur.enPanne = false;
    calculateur.appels = [];
    expect((await trajets(a.jeton, g)).map((t) => (t.calcule ? 'calcule' : t.raison))).toEqual([
      'calcule',
      'sans-itineraire',
      'lieu-manquant',
    ]);
    // La chaîne sans itinéraire est coupée pour isoler le trajet en cause.
    expect(calculateur.appels.map((c) => c.length)).toEqual([3, 2, 2]);
  });

  it('borne les requêtes par lecture ; les trajets suivants attendent la prochaine', async () => {
    const a = await utilisateur();
    const g = await groupe([a]);
    const total = REQUETES_PAR_LECTURE + 2;
    for (let i = 0; i <= total; i += 1) {
      const nom = lieu(`Halte ${String(i)}`);
      geocodeur.positions.set(nom, { latitude: 30 + i, longitude: 135 });
      await activite(g, a.id, `Halte ${String(i)}`, { lieu: nom, heure: `1${String(i)}:00` });
      // Chaque arrivée est isolée : une requête par trajet, après découpage des chaînes.
    }
    for (let i = 1; i <= total; i += 1) calculateur.sansRoute.add(30 + i);
    // Tous les lieux localisés d'abord (le géocodage s'étale sur deux lectures).
    await carte(a.jeton, g);
    await carte(a.jeton, g);

    const premiere = await trajets(a.jeton, g);
    expect(calculateur.appels).toHaveLength(REQUETES_PAR_LECTURE);
    expect(premiere.some((t) => !t.calcule && t.raison === 'en-attente')).toBe(true);

    // La chaîne entière, déjà connue sans itinéraire, n'est pas redemandée.
    const longueurChaine = calculateur.appels[0]?.length ?? 0;
    calculateur.appels = [];
    await trajets(a.jeton, g);
    expect(calculateur.appels.every((c) => c.length < longueurChaine)).toBe(true);
  });

  it('partage le calcul entre deux lectures simultanées du même groupe', async () => {
    const a = await utilisateur();
    const b = await utilisateur();
    const g = await groupe([a, b]);
    geocodeur.positions.set(lieu('Kobe trajets'), { latitude: 34.69, longitude: 135.19 });
    geocodeur.positions.set(lieu('Himeji trajets'), { latitude: 34.84, longitude: 134.69 });
    await activite(g, a.id, 'Kobe', { lieu: lieu('Kobe trajets'), heure: '09:00' });
    await activite(g, a.id, 'Himeji', { lieu: lieu('Himeji trajets'), heure: '15:00' });

    const [pourA, pourB] = await Promise.all([trajets(a.jeton, g), trajets(b.jeton, g)]);
    expect(pourA).toEqual(pourB);
    expect(pourA).toMatchObject([{ calcule: true }]);
    expect(calculateur.appels).toHaveLength(1);
  });

  it('préfère « lieu manquant » à « en attente » quand un des lieux ne sera jamais localisé', async () => {
    const a = await utilisateur();
    const g = await groupe([a]);
    await activite(g, a.id, 'Sans lieu', { heure: '09:00' });
    await activite(g, a.id, 'Plus tard', { lieu: lieu('Lieu lent'), heure: '15:00' });
    geocodeur.enPanne = true;

    expect(await trajets(a.jeton, g)).toMatchObject([{ calcule: false, raison: 'lieu-manquant' }]);
  });

  it('réserve les trajets aux membres actifs du groupe', async () => {
    const a = await utilisateur();
    const intrus = await utilisateur();
    const parti = await utilisateur();
    const g = await groupe([a], [parti]);

    expect(code(await lireTrajets(intrus.jeton, g))).toBe('ACCES_REFUSE');
    expect(code(await lireTrajets(parti.jeton, g))).toBe('ACCES_REFUSE');
    expect((await request(app).get(`/api/v1/groupes/${g}/trajets`)).status).toBe(401);
    expect(code(await lireTrajets(a.jeton, 'pas-un-uuid'))).toBe('ENTREE_INVALIDE');
    expect(await trajets(a.jeton, g)).toEqual([]);
    expect(calculateur.appels).toEqual([]);
  });
});
