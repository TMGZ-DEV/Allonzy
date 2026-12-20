// Tests du serveur temps réel : authentification au handshake (sans base), salons de groupe (allonzy_test).
import { randomUUID } from 'node:crypto';
import { createServer, type Server as ServeurHttp } from 'node:http';
import type { AddressInfo } from 'node:net';

import {
  type AccuseTempsReel,
  CHEMIN_TEMPS_REEL,
  type EvenementsClient,
  type EvenementsServeur,
} from '@allonzy/shared';
import { SignJWT } from 'jose';
import { io as connecter, type Socket } from 'socket.io-client';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';

import { JetonsAcces } from '../auth/jetons';
import type { PrismaClient } from '../base';
import { creerJournal } from '../journal';
import { preparerBaseDeTest, urlDeTest } from '../test/base-de-test';
import {
  creerTempsReel,
  fermerConnexions,
  LIMITE_EVENEMENTS,
  retirerDuGroupe,
  salonGroupe,
  type ServeurTempsReel,
  signalerAjout,
  signalerListeModifiee,
} from './serveur';

type Client = Socket<EvenementsServeur, EvenementsClient>;

const SECRET = 'secret-de-test-'.padEnd(48, 'x');
const jetonsAcces = new JetonsAcces(SECRET);
const logger = creerJournal({ LOG_LEVEL: 'silent' });
const ORIGINE = 'https://admise.test';

async function demarrer(prisma: PrismaClient) {
  const http = createServer();
  const io = creerTempsReel(http, { prisma, jetonsAcces, logger, originesCors: [ORIGINE] });
  await new Promise<void>((ok) => http.listen(0, '127.0.0.1', ok));
  return { http, io, url: `http://127.0.0.1:${String((http.address() as AddressInfo).port)}` };
}

async function arreter(http: ServeurHttp, io: ServeurTempsReel) {
  await io.close();
  http.closeAllConnections();
}

function client(
  url: string,
  auth?: Record<string, unknown>,
  extraHeaders?: Record<string, string>,
): Client {
  return connecter(url, {
    path: CHEMIN_TEMPS_REEL,
    auth,
    extraHeaders,
    transports: ['websocket'],
    reconnection: false,
    forceNew: true,
  });
}

/** Résout `true` si la connexion aboutit, sinon le message d'erreur. */
function issue(socket: Client): Promise<true | string> {
  return new Promise((ok) => {
    socket.once('connect', () => {
      ok(true);
    });
    socket.once('connect_error', (err) => {
      ok(err.message);
    });
  });
}

function envoyer(socket: Client, evenement: keyof EvenementsClient, corps: unknown) {
  return new Promise<AccuseTempsReel>((ok) => {
    // Corps non typé exprès : les tests envoient aussi des entrées invalides.
    socket.emit(evenement, corps as never, ok);
  });
}

const sockets: Client[] = [];
afterEach(() => {
  sockets.splice(0).forEach((s) => s.disconnect());
});
const garder = (s: Client) => (sockets.push(s), s);

describe('temps réel : connexion', () => {
  let http: ServeurHttp;
  let io: ServeurTempsReel;
  let url: string;

  beforeAll(async () => {
    // Base inutile ici : aucun de ces cas n'atteint une requête.
    ({ http, io, url } = await demarrer({} as PrismaClient));
  });
  afterAll(() => arreter(http, io));

  it('refuse une connexion sans jeton', async () => {
    expect(await issue(garder(client(url)))).toBe('NON_AUTHENTIFIE');
  });

  it('refuse un jeton invalide, signé par un autre secret ou mal formé', async () => {
    const autre = await new JetonsAcces('autre-secret-'.padEnd(48, 'y')).signer(randomUUID());
    for (const auth of [
      { jeton: 'abc' },
      { jeton: autre },
      { jeton: 42 },
      { token: 'x' },
      { jeton: '' },
    ]) {
      expect(await issue(garder(client(url, auth)))).toBe('NON_AUTHENTIFIE');
    }
  });

  it('refuse un jeton « alg: none »', async () => {
    const corps = Buffer.from(
      JSON.stringify({
        sub: randomUUID(),
        iss: 'allonzy-api',
        aud: 'allonzy-mobile',
        exp: Math.floor(Date.now() / 1000) + 600,
      }),
    ).toString('base64url');
    const entete = Buffer.from('{"alg":"none","typ":"JWT"}').toString('base64url');
    expect(await issue(garder(client(url, { jeton: `${entete}.${corps}.` })))).toBe(
      'NON_AUTHENTIFIE',
    );
  });

  it('accepte un jeton valide et refuse une origine web non listée', async () => {
    const jeton = await jetonsAcces.signer(randomUUID());
    expect(await issue(garder(client(url, { jeton })))).toBe(true);
    expect(await issue(garder(client(url, { jeton }, { Origin: ORIGINE })))).toBe(true);
    expect(await issue(garder(client(url, { jeton }, { Origin: 'https://pirate.test' })))).not.toBe(
      true,
    );
  });

  it('coupe la connexion à l’expiration du jeton', async () => {
    const jeton = await new SignJWT({})
      .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
      .setSubject(randomUUID())
      .setIssuer('allonzy-api')
      .setAudience('allonzy-mobile')
      .setExpirationTime(Math.floor(Date.now() / 1000) + 2)
      .sign(new TextEncoder().encode(SECRET));
    const socket = garder(client(url, { jeton }));
    expect(await issue(socket)).toBe(true);
    const raison = await new Promise((ok) => socket.once('disconnect', ok));
    expect(raison).toBe('io server disconnect');
  }, 10_000);

  it('refuse une entrée invalide et limite le débit', async () => {
    const socket = garder(client(url, { jeton: await jetonsAcces.signer(randomUUID()) }));
    await issue(socket);
    for (const corps of [{}, { groupeId: '1 OR 1=1' }, { groupeId: randomUUID(), role: 'ADMIN' }]) {
      expect(await envoyer(socket, 'groupe:rejoindre', corps)).toMatchObject({
        ok: false,
        erreur: { code: 'ENTREE_INVALIDE' },
      });
    }
    const reponses = await Promise.all(
      Array.from({ length: LIMITE_EVENEMENTS }, () => envoyer(socket, 'groupe:quitter', {})),
    );
    expect(reponses.at(-1)).toMatchObject({ ok: false, erreur: { code: 'TROP_DE_REQUETES' } });
  });
});

const urlBase = urlDeTest();

describe.skipIf(!urlBase)('temps réel : salons de groupe (allonzy_test)', () => {
  let prisma: PrismaClient;
  let http: ServeurHttp;
  let io: ServeurTempsReel;
  let url: string;
  const prefixe = `tr-${randomUUID().slice(0, 8)}`;
  const groupeIds: string[] = [];
  let compteur = 0;

  beforeAll(async () => {
    prisma = preparerBaseDeTest(urlBase);
    ({ http, io, url } = await demarrer(prisma));
  }, 60_000);

  afterAll(async () => {
    await arreter(http, io);
    await prisma.groupe.deleteMany({ where: { id: { in: groupeIds } } });
    await prisma.utilisateur.deleteMany({ where: { pseudoCle: { startsWith: prefixe } } });
    await prisma.$disconnect();
  });

  async function utilisateur(): Promise<{ id: string; jeton: string }> {
    compteur += 1;
    const pseudo = `${prefixe}-${String(compteur)}`;
    const u = await prisma.utilisateur.create({
      data: { pseudo, pseudoCle: pseudo },
      select: { id: true },
    });
    return { id: u.id, jeton: await jetonsAcces.signer(u.id) };
  }

  async function groupe(): Promise<string> {
    const g = await prisma.groupe.create({
      data: {
        nom: 'Voyage test',
        paysCode: 'JP',
        devise: 'EUR',
        dateDebut: new Date('2027-04-01'),
        dateFin: new Date('2027-04-10'),
      },
      select: { id: true },
    });
    groupeIds.push(g.id);
    return g.id;
  }

  async function membreConnecte(groupeId: string, { parti = false } = {}) {
    const u = await utilisateur();
    const m = await prisma.membre.create({
      data: { groupeId, utilisateurId: u.id },
      select: { id: true },
    });
    // Départ posé après l'arrivée (contrainte Membre_depart_apres_arrivee).
    if (parti) await prisma.membre.update({ where: { id: m.id }, data: { partiLe: new Date() } });
    const socket = garder(client(url, { jeton: u.jeton }));
    expect(await issue(socket)).toBe(true);
    return { ...u, socket };
  }

  /** Diffuse un événement de test au salon et indique quels sockets l'ont reçu. */
  async function recus(groupeId: string, clients: Client[]): Promise<boolean[]> {
    const attentes = clients.map(
      (s) =>
        new Promise<boolean>((ok) => {
          const minuterie = setTimeout(() => {
            ok(false);
          }, 300);
          s.onAny((nom) => {
            if (nom === 'essai') {
              clearTimeout(minuterie);
              ok(true);
            }
          });
        }),
    );
    // Événement hors contrat, réservé au test.
    (io.to(salonGroupe(groupeId)) as unknown as { emit: (nom: string) => boolean }).emit('essai');
    return Promise.all(attentes);
  }

  it('un membre actif rejoint le salon de son groupe et reçoit ses événements', async () => {
    const g = await groupe();
    const a = await membreConnecte(g);
    const b = await membreConnecte(g);
    expect(await envoyer(a.socket, 'groupe:rejoindre', { groupeId: g })).toEqual({ ok: true });
    expect(await envoyer(b.socket, 'groupe:rejoindre', { groupeId: g })).toEqual({ ok: true });
    expect(await recus(g, [a.socket, b.socket])).toEqual([true, true]);
  });

  it('refuse le salon à un non-membre, à un membre parti et pour un groupe inexistant', async () => {
    const g = await groupe();
    const autre = await groupe();
    const etranger = await membreConnecte(autre);
    const parti = await membreConnecte(g, { parti: true });
    const refus = { ok: false, erreur: { code: 'ACCES_REFUSE' } };
    expect(await envoyer(etranger.socket, 'groupe:rejoindre', { groupeId: g })).toMatchObject(
      refus,
    );
    expect(await envoyer(parti.socket, 'groupe:rejoindre', { groupeId: g })).toMatchObject(refus);
    expect(
      await envoyer(etranger.socket, 'groupe:rejoindre', { groupeId: randomUUID() }),
    ).toMatchObject(refus);
    expect(await recus(g, [etranger.socket, parti.socket])).toEqual([false, false]);
  });

  it('refuse le salon à un compte supprimé', async () => {
    const g = await groupe();
    const m = await membreConnecte(g);
    await prisma.utilisateur.update({ where: { id: m.id }, data: { supprimeLe: new Date() } });
    expect(await envoyer(m.socket, 'groupe:rejoindre', { groupeId: g })).toMatchObject({
      ok: false,
      erreur: { code: 'ACCES_REFUSE' },
    });
  });

  it('quitter le salon arrête la réception', async () => {
    const g = await groupe();
    const m = await membreConnecte(g);
    await envoyer(m.socket, 'groupe:rejoindre', { groupeId: g });
    expect(await envoyer(m.socket, 'groupe:quitter', { groupeId: g })).toEqual({ ok: true });
    expect(await recus(g, [m.socket])).toEqual([false]);
  });

  it('fermerConnexions coupe toutes les connexions de l’utilisateur, et elles seules', async () => {
    const g = await groupe();
    const vise = await membreConnecte(g);
    const autre = await membreConnecte(g);
    const secondeConnexion = garder(client(url, { jeton: vise.jeton }));
    await issue(secondeConnexion);
    const coupees = [vise.socket, secondeConnexion].map(
      (s) => new Promise((ok) => s.once('disconnect', ok)),
    );
    fermerConnexions(io, vise.id);
    expect(await Promise.all(coupees)).toEqual(['io server disconnect', 'io server disconnect']);
    expect(autre.socket.connected).toBe(true);
  });

  it('retirerDuGroupe sort toutes les connexions du membre et l’en avertit', async () => {
    const g = await groupe();
    const exclu = await membreConnecte(g);
    const reste = await membreConnecte(g);
    const secondeConnexion = garder(client(url, { jeton: exclu.jeton }));
    await issue(secondeConnexion);
    for (const s of [exclu.socket, secondeConnexion, reste.socket]) {
      await envoyer(s, 'groupe:rejoindre', { groupeId: g });
    }
    const avertis = [exclu.socket, secondeConnexion].map(
      (s) => new Promise((ok) => s.once('groupe:retire', ok)),
    );
    retirerDuGroupe(io, g, exclu.id);
    expect(await Promise.all(avertis)).toEqual([{ groupeId: g }, { groupeId: g }]);
    expect(await recus(g, [exclu.socket, secondeConnexion, reste.socket])).toEqual([
      false,
      false,
      true,
    ]);
  });

  it('signalerListeModifiee avertit le salon du groupe, et lui seul', async () => {
    const g = await groupe();
    const autreGroupe = await groupe();
    const a = await membreConnecte(g);
    const ailleurs = await membreConnecte(autreGroupe);
    expect(await envoyer(a.socket, 'groupe:rejoindre', { groupeId: g })).toEqual({ ok: true });
    expect(await envoyer(ailleurs.socket, 'groupe:rejoindre', { groupeId: autreGroupe })).toEqual({
      ok: true,
    });
    let ailleursAverti = false;
    ailleurs.socket.on('liste:modifiee', () => {
      ailleursAverti = true;
    });
    const averti = new Promise((ok) => a.socket.once('liste:modifiee', ok));
    signalerListeModifiee(io, g);
    expect(await averti).toEqual({ groupeId: g });
    expect(ailleursAverti).toBe(false);
  });

  it('signalerAjout avertit toutes les connexions du membre ajouté, et elles seules', async () => {
    const g = await groupe();
    const ajoute = await membreConnecte(g);
    const autre = await membreConnecte(g);
    const secondeConnexion = garder(client(url, { jeton: ajoute.jeton }));
    await issue(secondeConnexion);
    let autreAverti = false;
    autre.socket.on('groupe:ajoute', () => {
      autreAverti = true;
    });
    const avertis = [ajoute.socket, secondeConnexion].map(
      (s) => new Promise((ok) => s.once('groupe:ajoute', ok)),
    );
    signalerAjout(io, g, ajoute.id);
    expect(await Promise.all(avertis)).toEqual([{ groupeId: g }, { groupeId: g }]);
    expect(autreAverti).toBe(false);
  });
});
