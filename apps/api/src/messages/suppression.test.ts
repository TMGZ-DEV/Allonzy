// Tests du retrait d'un message par son auteur (T03.3) sur la base de test (voir test/base-de-test.ts).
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
  type MessageSupprime,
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
  diffuserSuppression,
  type ServeurTempsReel,
} from '../temps-reel/serveur';
import { preparerBaseDeTest, urlDeTest } from '../test/base-de-test';
import { routesMessages } from './routes';
import { ServiceMessages } from './service';

type Client = Socket<EvenementsServeur, EvenementsClient>;

const url = urlDeTest();
const SECRET = 'secret-de-test-'.padEnd(48, 'x');
const code = (res: { body: unknown }) => (res.body as CorpsErreur).erreur.code;

describe.skipIf(!url)('retrait d’un message (allonzy_test)', () => {
  let prisma: PrismaClient;
  let app: Express;
  let http: ServeurHttp;
  let io: ServeurTempsReel;
  let origine: string;
  const jetonsAcces = new JetonsAcces(SECRET);
  const logger = creerJournal({ LOG_LEVEL: 'silent' });
  const prefixe = `sup-${randomUUID().slice(0, 8)}`;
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
      surSuppression: (groupeId, messageId) => {
        diffuserSuppression(io, groupeId, messageId);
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

  const supprimer = (jeton: string, groupeId: string, messageId: string) =>
    request(app)
      .delete(`/api/v1/groupes/${groupeId}/messages/${messageId}`)
      .set('Authorization', `Bearer ${jeton}`);

  async function message(auteur: Compte, groupeId: string, contenu = 'Oups, mauvais groupe') {
    const res = await envoyer(auteur.jeton, groupeId, { contenu });
    expect(res.status).toBe(201);
    return res.body as Message;
  }

  const lister = async (compte: Compte, groupeId: string) =>
    (
      (
        await request(app)
          .get(`/api/v1/groupes/${groupeId}/messages`)
          .set('Authorization', `Bearer ${compte.jeton}`)
      ).body as ListeMessages
    ).messages;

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

  it('l’auteur retire son message : il disparaît pour tous les membres', async () => {
    const [a, b] = [await utilisateur(), await utilisateur()];
    const g = await groupe([a, b]);
    const garde = await message(a, g, 'Bonjour');
    const retire = await message(a, g);

    const res = await supprimer(a.jeton, g, retire.id);

    expect(res.status).toBe(204);
    expect(await lister(a, g)).toEqual([garde]);
    expect(await lister(b, g)).toEqual([garde]);
    // Déjà retiré : introuvable.
    const encore = await supprimer(a.jeton, g, retire.id);
    expect(encore.status).toBe(404);
    expect(code(encore)).toBe('MESSAGE_INTROUVABLE');
  });

  it('retire un sondage avec ses options et ses votes', async () => {
    const [a, b] = [await utilisateur(), await utilisateur()];
    const g = await groupe([a, b]);
    const cree = await envoyer(a.jeton, g, {
      contenu: 'On mange où ?',
      options: ['Pizza', 'Sushi'],
    });
    const s = cree.body as Message & { sondage: NonNullable<Message['sondage']> };
    await request(app)
      .put(`/api/v1/groupes/${g}/messages/${s.id}/vote`)
      .set('Authorization', `Bearer ${b.jeton}`)
      .send({ optionId: s.sondage.options[0]?.id });

    expect((await supprimer(a.jeton, g, s.id)).status).toBe(204);
    expect(await prisma.optionSondage.count({ where: { messageId: s.id } })).toBe(0);
    expect(await prisma.voteSondage.count({ where: { messageId: s.id } })).toBe(0);
  });

  it('un membre ne peut pas retirer le message d’un autre', async () => {
    const [a, b] = [await utilisateur(), await utilisateur()];
    const g = await groupe([a, b]);
    const m = await message(a, g);

    const res = await supprimer(b.jeton, g, m.id);

    expect(res.status).toBe(403);
    expect(code(res)).toBe('MESSAGE_NON_SUPPRIMABLE');
    expect(await lister(a, g)).toEqual([m]);
  });

  it('réserve le retrait aux membres actifs du groupe du message', async () => {
    const [a, etranger] = [await utilisateur(), await utilisateur()];
    const g = await groupe([a]);
    const ailleurs = await groupe([a, etranger]);
    const m = await message(a, g);
    const sesMessages = await message(etranger, ailleurs);

    // L'auteur, parti du groupe, ne peut plus y retirer son message.
    await prisma.membre.updateMany({
      where: { groupeId: ailleurs, utilisateurId: etranger.id },
      data: { partiLe: new Date() },
    });
    expect((await supprimer(etranger.jeton, ailleurs, sesMessages.id)).status).toBe(403);
    expect((await supprimer(etranger.jeton, g, m.id)).status).toBe(403);
    // Message visé par un autre groupe dont l'auteur est membre : introuvable, rien n'est retiré.
    expect((await supprimer(a.jeton, ailleurs, m.id)).status).toBe(404);
    const sansJeton = await request(app).delete(`/api/v1/groupes/${g}/messages/${m.id}`);
    expect(sansJeton.status).toBe(401);
    expect((await supprimer(a.jeton, g, 'pas-un-id')).status).toBe(400);
    expect(await prisma.message.count({ where: { id: { in: [m.id, sesMessages.id] } } })).toBe(2);
  });

  it('diffuse le retrait en direct aux membres connectés, à eux seuls', async () => {
    const [a, b, etranger] = [await utilisateur(), await utilisateur(), await utilisateur()];
    const g = await groupe([a, b]);
    const autre = await groupe([etranger]);
    const chezB = await rejoindre(b, g);
    const ailleurs = await rejoindre(etranger, autre);
    expect(chezB.accuse.ok && ailleurs.accuse.ok).toBe(true);
    const recus: MessageSupprime[] = [];
    const recusAilleurs: MessageSupprime[] = [];
    chezB.socket.on('message:supprime', (corps) => recus.push(corps));
    ailleurs.socket.on('message:supprime', (corps) => recusAilleurs.push(corps));
    const m = await message(a, g);

    // Un refus ne diffuse rien.
    expect((await supprimer(b.jeton, g, m.id)).status).toBe(403);
    expect((await supprimer(a.jeton, g, m.id)).status).toBe(204);

    await expect.poll(() => recus.length, { timeout: 2000 }).toBe(1);
    expect(recus).toEqual([{ groupeId: g, messageId: m.id }]);
    expect(recusAilleurs).toEqual([]);
  });
});
