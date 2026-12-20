// Tests des sondages de la messagerie (T03.4) sur la base de test (voir test/base-de-test.ts).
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
} from '@allonzy/shared';
import type { Express } from 'express';
import { io as connecter, type Socket } from 'socket.io-client';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';

import { creerApplication } from '../application';
import { JetonsAcces } from '../auth/jetons';
import type { PrismaClient } from '../base';
import type { CorpsErreur } from '../erreurs';
import { creerJournal } from '../journal';
import {
  creerTempsReel,
  diffuserMessage,
  diffuserModification,
  type ServeurTempsReel,
} from '../temps-reel/serveur';
import { preparerBaseDeTest, urlDeTest } from '../test/base-de-test';
import { routesMessages } from './routes';
import { ServiceMessages } from './service';

type Client = Socket<EvenementsServeur, EvenementsClient>;

const url = urlDeTest();
const SECRET = 'secret-de-test-'.padEnd(48, 'x');
const code = (res: { body: unknown }) => (res.body as CorpsErreur).erreur.code;

describe.skipIf(!url)('sondages de la messagerie (allonzy_test)', () => {
  let prisma: PrismaClient;
  let app: Express;
  let http: ServeurHttp;
  let io: ServeurTempsReel;
  let origine: string;
  const jetonsAcces = new JetonsAcces(SECRET);
  const logger = creerJournal({ LOG_LEVEL: 'silent' });
  const prefixe = `sdg-${randomUUID().slice(0, 8)}`;
  const groupeIds: string[] = [];
  const sockets: Client[] = [];
  let compteur = 0;

  beforeAll(async () => {
    prisma = preparerBaseDeTest(url);
    const service = new ServiceMessages(prisma, {
      surMessage: (message) => {
        diffuserMessage(io, message);
      },
      surModification: (message) => {
        diffuserModification(io, message);
      },
    });
    app = creerApplication(logger, (api) => {
      api.use(routesMessages(service, prisma, jetonsAcces, 1000));
    });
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
    jeton: string;
  }

  async function utilisateur(): Promise<Compte> {
    compteur += 1;
    const pseudo = `${prefixe}-U${String(compteur)}`;
    const u = await prisma.utilisateur.create({
      data: { pseudo, pseudoCle: pseudo.toLowerCase(), profilCreeLe: new Date() },
      select: { id: true },
    });
    return { id: u.id, jeton: await jetonsAcces.signer(u.id) };
  }

  async function groupe(membres: Compte[], partis: Compte[] = []) {
    const g = await prisma.groupe.create({
      data: {
        nom: 'Voyage test',
        paysCode: 'IT',
        devise: 'EUR',
        dateDebut: new Date('2027-04-01'),
        dateFin: new Date('2027-04-10'),
        membres: {
          create: [
            ...membres.map((m) => ({ utilisateurId: m.id })),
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

  const voter = (jeton: string, groupeId: string, messageId: string, corps: unknown) =>
    request(app)
      .put(`/api/v1/groupes/${groupeId}/messages/${messageId}/vote`)
      .set('Authorization', `Bearer ${jeton}`)
      .send(corps as object);

  async function sondage(auteur: Compte, groupeId: string, options = ['Pizza', 'Sushi', 'Tapas']) {
    const res = await envoyer(auteur.jeton, groupeId, { contenu: 'On mange où ?', options });
    expect(res.status).toBe(201);
    return res.body as Message & { sondage: NonNullable<Message['sondage']> };
  }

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

  it('crée un sondage : la question et ses options dans l’ordre, sans vote', async () => {
    const a = await utilisateur();
    const g = await groupe([a]);

    const cree = await sondage(a, g, [' Pizza ', 'Sushi']);

    expect(cree.contenu).toBe('On mange où ?');
    expect(cree.sondage.options.map((o) => [o.libelle, o.votants])).toEqual([
      ['Pizza', []],
      ['Sushi', []],
    ]);
    const liste = await request(app)
      .get(`/api/v1/groupes/${g}/messages`)
      .set('Authorization', `Bearer ${a.jeton}`);
    expect((liste.body as ListeMessages).messages).toEqual([cree]);
  });

  it('un message ordinaire n’a pas de sondage', async () => {
    const a = await utilisateur();
    const g = await groupe([a]);
    const res = await envoyer(a.jeton, g, { contenu: 'Salut' });
    expect(res.status).toBe(201);
    expect(res.body).not.toHaveProperty('sondage');
  });

  it.each([
    ['une seule option', ['Pizza']],
    ['sept options', ['a', 'b', 'c', 'd', 'e', 'f', 'g']],
    ['une option vide', ['Pizza', ' ']],
    ['deux options identiques', ['Pizza', 'pizza']],
  ])('refuse un sondage avec %s', async (_cas, options) => {
    const a = await utilisateur();
    const g = await groupe([a]);
    const res = await envoyer(a.jeton, g, { contenu: 'On mange où ?', options });
    expect(res.status).toBe(400);
    expect(code(res)).toBe('ENTREE_INVALIDE');
    expect(await prisma.message.count({ where: { groupeId: g } })).toBe(0);
  });

  it('un nouvel essai du même sondage ne le double pas ; un envoi différent au même id est refusé', async () => {
    const a = await utilisateur();
    const g = await groupe([a]);
    const id = randomUUID();
    const corps = { id, contenu: 'On mange où ?', options: ['Pizza', 'Sushi'] };

    const premier = await envoyer(a.jeton, g, corps);
    const second = await envoyer(a.jeton, g, corps);
    const texte = await envoyer(a.jeton, g, { id, contenu: 'On mange où ?' });

    expect(second.status).toBe(201);
    expect(second.body).toEqual(premier.body);
    expect(texte.status).toBe(409);
    const autresOptions = await envoyer(a.jeton, g, { ...corps, options: ['Pizza', 'Tapas'] });
    expect(autresOptions.status).toBe(409);
    expect(code(autresOptions)).toBe('IDENTIFIANT_PRIS');
    expect(await prisma.optionSondage.count({ where: { messageId: id } })).toBe(2);
  });

  it('chaque membre vote une fois et peut changer son vote', async () => {
    const [a, b] = [await utilisateur(), await utilisateur()];
    const g = await groupe([a, b]);
    const s = await sondage(a, g);
    const [pizza, sushi] = s.sondage.options.map((o) => o.id);

    const premier = await voter(b.jeton, g, s.id, { optionId: pizza });
    expect(premier.status).toBe(200);
    expect((premier.body as Message).sondage?.options.map((o) => o.votants)).toEqual([
      [b.id],
      [],
      [],
    ]);

    await voter(a.jeton, g, s.id, { optionId: sushi });
    const change = await voter(b.jeton, g, s.id, { optionId: sushi });
    expect((change.body as Message).sondage?.options.map((o) => o.votants)).toEqual([
      [],
      [a.id, b.id],
      [],
    ]);
    // Voter deux fois la même option ne compte qu'un vote.
    const encore = await voter(b.jeton, g, s.id, { optionId: sushi });
    expect((encore.body as Message).sondage?.options[1]?.votants).toHaveLength(2);
    expect(await prisma.voteSondage.count({ where: { messageId: s.id } })).toBe(2);
  });

  it('refuse un vote hors du sondage, sur un message ordinaire ou mal formé', async () => {
    const a = await utilisateur();
    const g = await groupe([a]);
    const s = await sondage(a, g);
    const autre = await sondage(a, g);
    const texte = (await envoyer(a.jeton, g, { contenu: 'Salut' })).body as Message;
    const optionAutre = autre.sondage.options[0]?.id;

    const horsSondage = await voter(a.jeton, g, s.id, { optionId: optionAutre });
    expect(horsSondage.status).toBe(404);
    expect(code(horsSondage)).toBe('SONDAGE_INTROUVABLE');
    expect((await voter(a.jeton, g, texte.id, { optionId: optionAutre })).status).toBe(404);
    expect((await voter(a.jeton, g, randomUUID(), { optionId: randomUUID() })).status).toBe(404);

    const malForme = await voter(a.jeton, g, s.id, { optionId: 'pizza' });
    expect(malForme.status).toBe(400);
    const champEnTrop = await voter(a.jeton, g, s.id, {
      optionId: s.sondage.options[0]?.id,
      utilisateurId: randomUUID(),
    });
    expect(champEnTrop.status).toBe(400);
    expect(await prisma.voteSondage.count({ where: { messageId: s.id } })).toBe(0);
  });

  it('réserve le vote aux membres actifs du groupe du sondage', async () => {
    const [a, parti, etranger] = [await utilisateur(), await utilisateur(), await utilisateur()];
    const g = await groupe([a], [parti]);
    const ailleurs = await groupe([etranger]);
    const s = await sondage(a, g);
    const optionId = s.sondage.options[0]?.id;

    expect((await voter(parti.jeton, g, s.id, { optionId })).status).toBe(403);
    expect((await voter(etranger.jeton, g, s.id, { optionId })).status).toBe(403);
    // Membre d'un autre groupe qui vise le sondage par son propre groupe : introuvable.
    expect((await voter(etranger.jeton, ailleurs, s.id, { optionId })).status).toBe(404);
    const sansJeton = await request(app)
      .put(`/api/v1/groupes/${g}/messages/${s.id}/vote`)
      .send({ optionId });
    expect(sansJeton.status).toBe(401);
    expect(await prisma.voteSondage.count({ where: { messageId: s.id } })).toBe(0);
  });

  it('diffuse en direct le sondage et ses résultats aux membres connectés, à eux seuls', async () => {
    const [a, b, etranger] = [await utilisateur(), await utilisateur(), await utilisateur()];
    const g = await groupe([a, b]);
    const autre = await groupe([etranger]);
    const chezA = await rejoindre(a, g);
    const ailleurs = await rejoindre(etranger, autre);
    expect(chezA.accuse.ok && ailleurs.accuse.ok).toBe(true);
    const nouveaux: Message[] = [];
    const modifies: Message[] = [];
    const recusAilleurs: Message[] = [];
    chezA.socket.on('message:nouveau', (m) => nouveaux.push(m));
    chezA.socket.on('message:modifie', (m) => modifies.push(m));
    ailleurs.socket.on('message:modifie', (m) => recusAilleurs.push(m));

    const s = await sondage(b, g);
    const vote = await voter(b.jeton, g, s.id, { optionId: s.sondage.options[2]?.id });

    await expect.poll(() => modifies.length, { timeout: 2000 }).toBe(1);
    expect(nouveaux).toEqual([s]);
    expect(modifies[0]).toEqual(vote.body);
    expect(recusAilleurs).toEqual([]);
  });
});
