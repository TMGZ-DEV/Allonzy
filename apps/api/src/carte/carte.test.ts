// Tests de la carte des activités d'un groupe (T10.1) sur la base de test (voir test/base-de-test.ts),
// avec un géocodeur simulé : aucune requête vers Nominatim.
import { randomUUID } from 'node:crypto';

import type { CarteGroupe } from '@allonzy/shared';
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
import { routesCarte } from './routes';
import {
  cleLieu,
  DELAI_NOUVEL_ESSAI_MS,
  NOUVEAUX_LIEUX_PAR_REQUETE,
  ServiceCarte,
} from './service';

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
}

describe.skipIf(!url)('carte des activités d’un groupe (allonzy_test)', () => {
  let prisma: PrismaClient;
  let app: Express;
  const jetonsAcces = new JetonsAcces(SECRET);
  const geocodeur = new GeocodeurSimule();
  let horloge = Date.now();
  const prefixe = `carte-${randomUUID().slice(0, 8)}`;
  const groupeIds: string[] = [];
  let compteur = 0;

  beforeAll(() => {
    prisma = preparerBaseDeTest(url);
    app = creerApplication(creerJournal({ LOG_LEVEL: 'silent' }), (api) => {
      api.use(routesCarte(new ServiceCarte(prisma, geocodeur, () => horloge), prisma, jetonsAcces));
    });
  }, 60_000);

  beforeEach(() => {
    geocodeur.positions.clear();
    geocodeur.appels = [];
    geocodeur.enPanne = false;
    geocodeur.delaiMs = 0;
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
});
