// Tests de l'envoi et de la diffusion en temps réel des messages d'un groupe (T03.1) sur la base de test (voir test/base-de-test.ts).
import { randomUUID } from 'node:crypto';
import { createServer, type Server as ServeurHttp } from 'node:http';
import type { AddressInfo } from 'node:net';

import {
  type AccuseTempsReel,
  CHEMIN_TEMPS_REEL,
  type EvenementsClient,
  type EvenementsServeur,
  type ListeMessages,
  type Message,
  MESSAGE_MAX,
  MESSAGES_PAR_PAGE,
} from '@allonzy/shared';
import type { Express } from 'express';
import { io as connecter, type Socket } from 'socket.io-client';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';

import { creerApplication } from '../application';
import { JetonsAcces } from '../auth/jetons';
import { type PrismaClient, RoleMembre } from '../base';
import type { CorpsErreur } from '../erreurs';
import { creerJournal } from '../journal';
import { creerTempsReel, diffuserMessage, type ServeurTempsReel } from '../temps-reel/serveur';
import { preparerBaseDeTest, urlDeTest } from '../test/base-de-test';
import { routesMessages } from './routes';
import { ServiceMessages } from './service';

type Client = Socket<EvenementsServeur, EvenementsClient>;

const url = urlDeTest();
const SECRET = 'secret-de-test-'.padEnd(48, 'x');
const code = (res: { body: unknown }) => (res.body as CorpsErreur).erreur.code;

describe.skipIf(!url)('messagerie d’un groupe (allonzy_test)', () => {
  let prisma: PrismaClient;
  let app: Express;
  let http: ServeurHttp;
  let io: ServeurTempsReel;
  let origine: string;
  const jetonsAcces = new JetonsAcces(SECRET);
  const logger = creerJournal({ LOG_LEVEL: 'silent' });
  const prefixe = `msg-${randomUUID().slice(0, 8)}`;
  const groupeIds: string[] = [];
  const sockets: Client[] = [];
  let compteur = 0;

  beforeAll(async () => {
    prisma = preparerBaseDeTest(url);
    const service = new ServiceMessages(prisma, {
      surMessage: (message) => {
        diffuserMessage(io, message);
      },
    });
    app = creerApplication(logger, (api) => {
      api.use(routesMessages(service, prisma, jetonsAcces, 1000));
    });
    // Même montage qu'en production : Socket.IO sur le serveur HTTP de l'API.
    http = createServer(app);
    io = creerTempsReel(http, { prisma, jetonsAcces, logger });
    await new Promise<void>((ok) => http.listen(0, '127.0.0.1', ok));
    origine = `http://127.0.0.1:${String((http.address() as AddressInfo).port)}`;
  }, 60_000);

  afterEach(() => {
    sockets.splice(0).forEach((s) => s.disconnect());
  });

  afterAll(async () => {
    await io.close();
    http.closeAllConnections();
    await prisma.groupe.deleteMany({ where: { id: { in: groupeIds } } });
    await prisma.utilisateur.deleteMany({ where: { pseudoCle: { startsWith: prefixe } } });
    await prisma.$disconnect();
  });

  interface Compte {
    id: string;
    pseudo: string;
    jeton: string;
  }

  async function utilisateur(): Promise<Compte> {
    compteur += 1;
    const pseudo = `${prefixe}-U${String(compteur)}`;
    const u = await prisma.utilisateur.create({
      data: { pseudo, pseudoCle: pseudo.toLowerCase(), profilCreeLe: new Date() },
      select: { id: true },
    });
    return { id: u.id, pseudo, jeton: await jetonsAcces.signer(u.id) };
  }

  /** Groupe dont le premier compte est administrateur ; `partis` ont quitté le groupe. */
  async function groupe(membres: Compte[], partis: Compte[] = []) {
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

  const envoyer = (jeton: string, groupeId: string, corps: unknown) =>
    request(app)
      .post(`/api/v1/groupes/${groupeId}/messages`)
      .set('Authorization', `Bearer ${jeton}`)
      .send(corps as object);

  const lister = (jeton: string, groupeId: string, requete: Record<string, string> = {}) =>
    request(app)
      .get(`/api/v1/groupes/${groupeId}/messages`)
      .query(requete)
      .set('Authorization', `Bearer ${jeton}`);

  /** Connexion Socket.IO ouverte, puis salon du groupe demandé ; rend le socket et l'accusé. */
  async function rejoindre(compte: Compte, groupeId: string) {
    const socket: Client = connecter(origine, {
      path: CHEMIN_TEMPS_REEL,
      auth: { jeton: compte.jeton },
      transports: ['websocket'],
      reconnection: false,
      forceNew: true,
    });
    sockets.push(socket);
    await new Promise<void>((ok, ko) => {
      socket.once('connect', ok);
      socket.once('connect_error', ko);
    });
    const accuse = await new Promise<AccuseTempsReel>((ok) => {
      socket.emit('groupe:rejoindre', { groupeId }, ok);
    });
    return { socket, accuse };
  }

  /** Messages reçus par un socket, au fil de l'eau. */
  function recus(socket: Client): Message[] {
    const liste: Message[] = [];
    socket.on('message:nouveau', (m) => liste.push(m));
    return liste;
  }

  it('envoie un message avec son auteur et son horodatage', async () => {
    const [a, b] = [await utilisateur(), await utilisateur()];
    const g = await groupe([a, b]);
    const avant = Date.now();

    const res = await envoyer(b.jeton, g, { contenu: '  On réserve le tram 28 ?  ' });

    expect(res.status).toBe(201);
    const message = res.body as Message;
    expect(message).toMatchObject({
      groupeId: g,
      contenu: 'On réserve le tram 28 ?',
      auteur: { utilisateurId: b.id, pseudo: b.pseudo },
    });
    expect(Object.keys(message.auteur).sort()).toEqual(['pseudo', 'utilisateurId']);
    const instant = Date.parse(message.creeLe);
    expect(instant).toBeGreaterThanOrEqual(avant - 1000);
    expect(instant).toBeLessThanOrEqual(Date.now() + 1000);
  });

  it('diffuse le message à tous les membres connectés en moins de 2 secondes', async () => {
    const [a, b, c, etranger] = await Promise.all([
      utilisateur(),
      utilisateur(),
      utilisateur(),
      utilisateur(),
    ]);
    const g = await groupe([a, b, c]);
    const autre = await groupe([etranger]);
    const chezA = await rejoindre(a, g);
    const chezB = await rejoindre(b, g);
    const chezC = await rejoindre(c, g);
    const intrus = await rejoindre(etranger, g);
    const ailleurs = await rejoindre(etranger, autre);
    expect([chezA, chezB, chezC].every((x) => x.accuse.ok)).toBe(true);
    expect(intrus.accuse.ok).toBe(false);
    const [recuA, recuB, recuC, recuIntrus, recuAilleurs] = [
      recus(chezA.socket),
      recus(chezB.socket),
      recus(chezC.socket),
      recus(intrus.socket),
      recus(ailleurs.socket),
    ];

    const debut = Date.now();
    const res = await envoyer(a.jeton, g, { contenu: 'L’appart est réservé !' });
    expect(res.status).toBe(201);
    await expect
      .poll(() => recuB.length + recuC.length + recuA.length, { timeout: 2000, interval: 10 })
      .toBe(3);
    expect(Date.now() - debut).toBeLessThan(2000);

    // L'auteur le reçoit aussi (ses autres appareils), identique à la réponse HTTP.
    for (const liste of [recuA, recuB, recuC]) expect(liste).toEqual([res.body]);
    expect(recuIntrus).toEqual([]);
    expect(recuAilleurs).toEqual([]);
  });

  it('refuse un message vide, fait d’espaces ou de plus de 2 000 caractères', async () => {
    const a = await utilisateur();
    const g = await groupe([a]);
    for (const corps of [
      { contenu: '' },
      { contenu: '   \n ' },
      { contenu: 'a'.repeat(MESSAGE_MAX + 1) },
      {},
      { contenu: 42 },
      { contenu: 'Salut', auteurId: randomUUID() },
    ]) {
      const res = await envoyer(a.jeton, g, corps);
      expect(res.status).toBe(400);
      expect(code(res)).toBe('ENTREE_INVALIDE');
    }
    expect((await envoyer(a.jeton, g, { contenu: 'é'.repeat(MESSAGE_MAX) })).status).toBe(201);
    expect(await prisma.message.count({ where: { groupeId: g } })).toBe(1);
  });

  it('un nouvel essai avec le même identifiant ne crée ni doublon ni nouvelle diffusion', async () => {
    const [a, b] = [await utilisateur(), await utilisateur()];
    const g = await groupe([a, b]);
    const autre = await groupe([a]);
    const { socket } = await rejoindre(b, g);
    const chezB = recus(socket);
    const id = randomUUID();

    const premier = await envoyer(a.jeton, g, { id, contenu: 'On part à 8 h' });
    expect(premier.status).toBe(201);
    expect((premier.body as Message).id).toBe(id);
    const second = await envoyer(a.jeton, g, { id, contenu: 'On part à 8 h' });
    expect(second.status).toBe(201);
    expect(second.body).toEqual(premier.body);
    expect(await prisma.message.count({ where: { groupeId: g } })).toBe(1);

    // Même identifiant par un autre auteur ou dans un autre groupe : refusé, sans rien révéler.
    expect(code(await envoyer(b.jeton, g, { id, contenu: 'Pirate' }))).toBe('IDENTIFIANT_PRIS');
    expect(code(await envoyer(a.jeton, autre, { id, contenu: 'Ailleurs' }))).toBe(
      'IDENTIFIANT_PRIS',
    );
    expect(await prisma.message.count({ where: { id } })).toBe(1);

    await new Promise((ok) => setTimeout(ok, 200));
    expect(chezB.map((m) => m.id)).toEqual([id]);
  });

  it('réserve l’envoi et la lecture aux membres actifs du groupe', async () => {
    const [a, parti, etranger] = [await utilisateur(), await utilisateur(), await utilisateur()];
    const g = await groupe([a], [parti]);

    for (const compte of [parti, etranger]) {
      const envoi = await envoyer(compte.jeton, g, { contenu: 'Coucou' });
      expect(envoi.status).toBe(403);
      expect(code(envoi)).toBe('ACCES_REFUSE');
      expect((await lister(compte.jeton, g)).status).toBe(403);
    }
    // Groupe inexistant : même réponse qu'un groupe dont on n'est pas membre.
    expect((await envoyer(a.jeton, randomUUID(), { contenu: 'Coucou' })).status).toBe(403);
    expect(
      (await request(app).post(`/api/v1/groupes/${g}/messages`).send({ contenu: 'x' })).status,
    ).toBe(401);
    expect(await prisma.message.count({ where: { groupeId: g } })).toBe(0);
  });

  it('liste les derniers messages du groupe, du plus ancien au plus récent', async () => {
    const [a, b] = [await utilisateur(), await utilisateur()];
    const g = await groupe([a, b]);
    const autre = await groupe([a]);
    const debut = Date.parse('2027-04-01T08:00:00Z');
    await prisma.message.createMany({
      data: Array.from({ length: MESSAGES_PAR_PAGE + 2 }, (_, i) => ({
        groupeId: g,
        auteurId: i % 2 === 0 ? a.id : b.id,
        contenu: `Message ${String(i)}`,
        creeLe: new Date(debut + i * 60_000),
      })),
    });
    await envoyer(a.jeton, autre, { contenu: 'Ailleurs' });

    const res = await lister(b.jeton, g);

    expect(res.status).toBe(200);
    const { messages, plusAnciens } = res.body as ListeMessages;
    expect(plusAnciens).toBe(true);
    expect(messages).toHaveLength(MESSAGES_PAR_PAGE);
    expect(messages[0]?.contenu).toBe('Message 2');
    expect(messages.at(-1)).toMatchObject({
      contenu: `Message ${String(MESSAGES_PAR_PAGE + 1)}`,
      auteur: { utilisateurId: b.id, pseudo: b.pseudo },
    });
  });

  it('pagine l’historique vers les anciens messages, sans trou ni doublon (T03.2)', async () => {
    const [a, b] = [await utilisateur(), await utilisateur()];
    const g = await groupe([a, b]);
    const total = MESSAGES_PAR_PAGE * 2 + 5;
    const debut = Date.parse('2027-04-01T08:00:00Z');
    await prisma.message.createMany({
      data: Array.from({ length: total }, (_, i) => ({
        groupeId: g,
        auteurId: i % 2 === 0 ? a.id : b.id,
        contenu: `Message ${String(i)}`,
        // Par trois messages au même instant : le curseur départage par identifiant.
        creeLe: new Date(debut + Math.floor(i / 3) * 60_000),
      })),
    });

    const lus: Message[] = [];
    let avant: string | undefined;
    let pages = 0;
    for (;;) {
      const res = await lister(b.jeton, g, avant ? { avant } : {});
      expect(res.status).toBe(200);
      const page = res.body as ListeMessages;
      pages += 1;
      lus.unshift(...page.messages);
      if (!page.plusAnciens) break;
      avant = page.messages[0]?.id;
    }

    expect(pages).toBe(3);
    expect(lus).toHaveLength(total);
    expect(new Set(lus.map((m) => m.id)).size).toBe(total);
    // Ordre chronologique d'un bout à l'autre de l'historique.
    const instants = lus.map((m) => Date.parse(m.creeLe));
    expect(instants).toEqual([...instants].sort((x, y) => x - y));
    // À instant égal, l'ordre suit l'identifiant, comme le curseur.
    lus.forEach((m, i) => {
      const suivant = lus[i + 1];
      if (suivant?.creeLe === m.creeLe) expect(m.id < suivant.id).toBe(true);
    });
  });

  it('refuse un curseur invalide ou pris dans un autre groupe', async () => {
    const a = await utilisateur();
    const g = await groupe([a]);
    const autre = await groupe([a]);
    const ailleurs = (await envoyer(a.jeton, autre, { contenu: 'Ailleurs' })).body as Message;

    const pasUnId = await lister(a.jeton, g, { avant: 'abc' });
    expect(pasUnId.status).toBe(400);
    expect(code(pasUnId)).toBe('ENTREE_INVALIDE');
    expect((await lister(a.jeton, g, { inconnu: 'x' })).status).toBe(400);

    const horsGroupe = await lister(a.jeton, g, { avant: ailleurs.id });
    expect(horsGroupe.status).toBe(404);
    expect(code(horsGroupe)).toBe('MESSAGE_INTROUVABLE');
    expect((await lister(a.jeton, g, { avant: randomUUID() })).status).toBe(404);
  });

  it('répond 403 à un non-membre même avec un curseur valide', async () => {
    const [a, etranger] = [await utilisateur(), await utilisateur()];
    const g = await groupe([a]);
    const m = (await envoyer(a.jeton, g, { contenu: 'Secret' })).body as Message;
    expect((await lister(etranger.jeton, g, { avant: m.id })).status).toBe(403);
  });
});
