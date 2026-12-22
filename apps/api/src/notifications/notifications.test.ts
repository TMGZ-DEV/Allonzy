// Tests des notifications push (T11.0) sur la base de test, avec un envoyeur Expo simulé.
import { randomUUID } from 'node:crypto';

import type { Express } from 'express';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { creerApplication } from '../application';
import { JetonsAcces } from '../auth/jetons';
import { type PrismaClient, RoleMembre } from '../base';
import type { CorpsErreur } from '../erreurs';
import { creerJournal } from '../journal';
import { routesMessages } from '../messages/routes';
import { ServiceMessages } from '../messages/service';
import { preparerBaseDeTest, urlDeTest } from '../test/base-de-test';
import type { EnvoyeurPush, IssuePush, MessagePush } from './expo';
import { routesNotifications } from './routes';
import { DELAI_ENTRE_MESSAGES_MS, ServiceNotifications } from './service';

const url = urlDeTest();
const SECRET = 'secret-de-test-'.padEnd(48, 'x');
const code = (res: { body: unknown }) => (res.body as CorpsErreur).erreur.code;
const journal = creerJournal({ LOG_LEVEL: 'silent' });

/** Envoyeur simulé : garde les messages reçus et répond ce que le test a prévu par jeton. */
class EnvoyeurSimule implements EnvoyeurPush {
  envois: MessagePush[][] = [];
  issues = new Map<string, IssuePush>();
  recus = new Map<string, IssuePush>();
  panne = false;
  tentatives = 0;

  envoyer(messages: readonly MessagePush[]): Promise<IssuePush[]> {
    this.tentatives += 1;
    if (this.panne) return Promise.reject(new Error('Expo injoignable'));
    this.envois.push([...messages]);
    return Promise.resolve(
      messages.map((m) => this.issues.get(m.to) ?? { statut: 'ok', id: `ticket-${m.to}` }),
    );
  }

  lireRecus(ids: readonly string[]): Promise<Map<string, IssuePush>> {
    return Promise.resolve(new Map([...this.recus].filter(([id]) => ids.includes(id))));
  }
}

describe.skipIf(!url)('notifications push (allonzy_test)', () => {
  let prisma: PrismaClient;
  let app: Express;
  const envoyeur = new EnvoyeurSimule();
  const taches: (() => void)[] = [];
  let service: ServiceNotifications;
  let horloge = 0;
  const jetonsAcces = new JetonsAcces(SECRET);
  const prefixe = `notif-${randomUUID().slice(0, 8)}`;
  const groupeIds: string[] = [];
  let compteur = 0;

  beforeAll(() => {
    prisma = preparerBaseDeTest(url);
    service = new ServiceNotifications(prisma, {
      envoyeur,
      logger: journal,
      planifier: (tache) => taches.push(tache),
      maintenant: () => horloge,
    });
    app = creerApplication(journal, (api) => {
      api.use(routesNotifications(service, prisma, jetonsAcces));
      const messages = new ServiceMessages(prisma, {
        surMessage: (message) => void service.notifierMessage(message),
      });
      api.use(routesMessages(messages, prisma, jetonsAcces));
    });
  }, 60_000);

  afterAll(async () => {
    await prisma.groupe.deleteMany({ where: { id: { in: groupeIds } } });
    await prisma.utilisateur.deleteMany({ where: { pseudoCle: { startsWith: prefixe } } });
    await prisma.$disconnect();
  });

  async function utilisateur() {
    compteur += 1;
    const n = String(compteur); // figé avant l'await : appelé en parallèle
    const pseudo = `${prefixe}-U${n}`;
    const u = await prisma.utilisateur.create({
      data: { pseudo, pseudoCle: pseudo.toLowerCase(), profilCreeLe: new Date() },
      select: { id: true },
    });
    const jeton = `ExponentPushToken[${prefixe}-${n}]`;
    return { id: u.id, acces: await jetonsAcces.signer(u.id), jeton };
  }

  async function groupe(membres: { id: string }[]) {
    const g = await prisma.groupe.create({
      data: {
        nom: 'Voyage test',
        paysCode: 'JP',
        devise: 'EUR',
        dateDebut: new Date('2027-04-01'),
        dateFin: new Date('2027-04-10'),
        membres: {
          create: membres.map((m, i) => ({
            utilisateurId: m.id,
            role: i === 0 ? RoleMembre.ADMIN : RoleMembre.MEMBRE,
          })),
        },
      },
      select: { id: true },
    });
    groupeIds.push(g.id);
    return g.id;
  }

  const enregistrer = (acces: string, corps: unknown) =>
    request(app)
      .put('/api/v1/notifications/appareil')
      .set('Authorization', `Bearer ${acces}`)
      .send(corps as object);
  const lireReglage = (acces: string, groupeId: string) =>
    request(app)
      .get(`/api/v1/groupes/${groupeId}/notifications`)
      .set('Authorization', `Bearer ${acces}`);
  const regler = (acces: string, groupeId: string, corps: unknown) =>
    request(app)
      .put(`/api/v1/groupes/${groupeId}/notifications`)
      .set('Authorization', `Bearer ${acces}`)
      .send(corps as object);
  const proprietaire = async (jeton: string) =>
    (await prisma.appareilNotification.findUnique({ where: { jeton } }))?.utilisateurId ?? null;

  describe('jeton de l’appareil', () => {
    it('enregistre le téléphone, une seule fois, puis le passe au dernier compte connecté', async () => {
      const a = await utilisateur();
      const b = await utilisateur();
      await enregistrer(a.acces, { jeton: a.jeton }).expect(204);
      await enregistrer(a.acces, { jeton: a.jeton }).expect(204);
      expect(await prisma.appareilNotification.count({ where: { jeton: a.jeton } })).toBe(1);
      expect(await proprietaire(a.jeton)).toBe(a.id);
      await enregistrer(b.acces, { jeton: a.jeton }).expect(204);
      expect(await proprietaire(a.jeton)).toBe(b.id);
    });

    it('refuse un jeton invalide (400) et une requête sans session (401)', async () => {
      const a = await utilisateur();
      expect(code(await enregistrer(a.acces, { jeton: 'pas-un-jeton' }).expect(400))).toBe(
        'ENTREE_INVALIDE',
      );
      await enregistrer(a.acces, { jeton: a.jeton, utilisateurId: randomUUID() }).expect(400);
      await request(app).put('/api/v1/notifications/appareil').send({ jeton: a.jeton }).expect(401);
      expect(await proprietaire(a.jeton)).toBeNull();
    });
  });

  describe('couper les notifications d’un groupe', () => {
    it('est actif par défaut, se coupe et se rallume, pour ce membre seulement', async () => {
      const a = await utilisateur();
      const b = await utilisateur();
      const g = await groupe([a, b]);
      expect((await lireReglage(a.acces, g).expect(200)).body).toEqual({ coupees: false });
      expect((await regler(a.acces, g, { coupees: true }).expect(200)).body).toEqual({
        coupees: true,
      });
      expect((await lireReglage(a.acces, g).expect(200)).body).toEqual({ coupees: true });
      expect((await lireReglage(b.acces, g).expect(200)).body).toEqual({ coupees: false });
      await regler(a.acces, g, { coupees: false }).expect(200);
      expect((await lireReglage(a.acces, g).expect(200)).body).toEqual({ coupees: false });
    });

    it('refuse un non-membre (403), un ancien membre (403) et un corps invalide (400)', async () => {
      const a = await utilisateur();
      const intrus = await utilisateur();
      const parti = await utilisateur();
      const g = await groupe([a, parti]);
      await prisma.membre.updateMany({
        where: { groupeId: g, utilisateurId: parti.id },
        data: { partiLe: new Date() },
      });
      expect(code(await lireReglage(intrus.acces, g).expect(403))).toBe('ACCES_REFUSE');
      expect(code(await regler(intrus.acces, g, { coupees: true }).expect(403))).toBe(
        'ACCES_REFUSE',
      );
      await regler(parti.acces, g, { coupees: true }).expect(403);
      await regler(a.acces, g, { coupees: 'oui' }).expect(400);
      await regler(a.acces, g, { coupees: true, membreId: randomUUID() }).expect(400);
      await request(app).get(`/api/v1/groupes/${g}/notifications`).expect(401);
    });
  });

  describe('envoi', () => {
    it('prévient les membres actifs qui n’ont pas coupé le groupe, sauf l’auteur', async () => {
      const [auteur, ami, muet, parti, ailleurs] = await Promise.all([
        utilisateur(),
        utilisateur(),
        utilisateur(),
        utilisateur(),
        utilisateur(),
      ]);
      const g = await groupe([auteur, ami, muet, parti]);
      await groupe([ailleurs]);
      for (const u of [auteur, ami, muet, parti, ailleurs]) {
        await prisma.appareilNotification.create({ data: { jeton: u.jeton, utilisateurId: u.id } });
      }
      await prisma.membre.updateMany({
        where: { groupeId: g, utilisateurId: muet.id },
        data: { notificationsCoupees: true },
      });
      await prisma.membre.updateMany({
        where: { groupeId: g, utilisateurId: parti.id },
        data: { partiLe: new Date() },
      });
      envoyeur.envois = [];

      await service.notifierGroupe({ type: 'message', groupeId: g }, [auteur.id]);

      expect(envoyeur.envois).toHaveLength(1);
      expect(envoyeur.envois[0]).toEqual([
        {
          to: ami.jeton,
          title: 'Voyage test',
          body: 'Nouveau message',
          data: { type: 'message', groupeId: g },
          sound: 'default',
        },
      ]);
    });

    it('n’affiche que le nom du groupe et un intitulé générique, jamais le contenu', async () => {
      const a = await utilisateur();
      const g = await groupe([a]);
      await prisma.appareilNotification.create({ data: { jeton: a.jeton, utilisateurId: a.id } });
      envoyeur.envois = [];
      await service.notifierGroupe({ type: 'depense', groupeId: g });
      const [message] = envoyeur.envois[0] ?? [];
      expect(message).toMatchObject({
        title: 'Voyage test',
        body: 'Nouvelle dépense',
        data: { type: 'depense', groupeId: g },
      });
      expect(Object.keys(message?.data ?? {})).toEqual(['type', 'groupeId']);
    });

    it('supprime les jetons qu’Expo déclare invalides, à l’envoi puis dans les reçus', async () => {
      const [a, b, c] = await Promise.all([utilisateur(), utilisateur(), utilisateur()]);
      const g = await groupe([a, b, c]);
      for (const u of [a, b, c]) {
        await prisma.appareilNotification.create({ data: { jeton: u.jeton, utilisateurId: u.id } });
      }
      envoyeur.issues.set(a.jeton, { statut: 'erreur', code: 'DeviceNotRegistered' });
      envoyeur.issues.set(b.jeton, { statut: 'erreur', code: 'MessageRateExceeded' });
      envoyeur.recus.set(`ticket-${c.jeton}`, { statut: 'erreur', code: 'DeviceNotRegistered' });
      taches.length = 0;

      await service.notifierGroupe({ type: 'message', groupeId: g });

      expect(await proprietaire(a.jeton)).toBeNull();
      expect(await proprietaire(b.jeton)).toBe(b.id);
      expect(await proprietaire(c.jeton)).toBe(c.id);
      // Reçus lus plus tard (un quart d'heure en vrai), ici tout de suite.
      expect(taches).toHaveLength(1);
      taches[0]?.();
      await expect.poll(() => proprietaire(c.jeton)).toBeNull();
      expect(await proprietaire(b.jeton)).toBe(b.id);
    });

    it('ne rejette jamais : Expo injoignable n’empêche pas l’action', async () => {
      const a = await utilisateur();
      const g = await groupe([a]);
      await prisma.appareilNotification.create({ data: { jeton: a.jeton, utilisateurId: a.id } });
      envoyeur.panne = true;
      try {
        await expect(
          service.notifierGroupe({ type: 'message', groupeId: g }),
        ).resolves.toBeUndefined();
      } finally {
        envoyeur.panne = false;
      }
      expect(await proprietaire(a.jeton)).toBe(a.id);
    });
  });

  describe('nouveau message (T11.1)', () => {
    const ecrire = (acces: string, groupeId: string, corps: object) =>
      request(app)
        .post(`/api/v1/groupes/${groupeId}/messages`)
        .set('Authorization', `Bearer ${acces}`)
        .send(corps);

    async function groupeAvecTelephones() {
      const [auteur, ami, muet] = await Promise.all([utilisateur(), utilisateur(), utilisateur()]);
      const g = await groupe([auteur, ami, muet]);
      for (const u of [auteur, ami, muet]) {
        await enregistrer(u.acces, { jeton: u.jeton }).expect(204);
      }
      await regler(muet.acces, g, { coupees: true }).expect(200);
      envoyeur.envois = [];
      return { auteur, ami, muet, g };
    }
    const destinataires = () => envoyeur.envois.map((envoi) => envoi.map((m) => m.to));

    it('prévient les autres membres, ni l’auteur ni celui qui a coupé le groupe', async () => {
      const { auteur, ami, g } = await groupeAvecTelephones();
      await ecrire(auteur.acces, g, { contenu: 'Rendez-vous secret' }).expect(201);
      await expect.poll(destinataires).toEqual([[ami.jeton]]);
      expect(JSON.stringify(envoyeur.envois)).not.toContain('Rendez-vous secret');
    });

    it('ne prévient qu’une fois quand le même envoi est rejoué', async () => {
      const { auteur, ami, g } = await groupeAvecTelephones();
      const corps = { id: randomUUID(), contenu: 'Bonjour' };
      await ecrire(auteur.acces, g, corps).expect(201);
      await expect.poll(destinataires).toEqual([[ami.jeton]]);
      // Délai passé : seul le rejeu, et non l'espacement, explique l'absence de notification.
      horloge += DELAI_ENTRE_MESSAGES_MS;
      await ecrire(auteur.acces, g, corps).expect(201);
      // Message suivant, d'un autre auteur : son envoi prouve que le rejeu n'en a pas produit.
      await ecrire(ami.acces, g, { contenu: 'Salut' }).expect(201);
      await expect
        .poll(() => destinataires().flat().sort())
        .toEqual([ami.jeton, auteur.jeton].sort());
    });

    it('messages rapprochés : une seule notification par membre, puis de nouveau après le délai', async () => {
      const { auteur, ami, g } = await groupeAvecTelephones();
      const second = `${ami.jeton.slice(0, -1)}-bis]`;
      await enregistrer(ami.acces, { jeton: second }).expect(204);
      const message = (utilisateurId: string) => ({
        id: randomUUID(),
        groupeId: g,
        contenu: 'Bonjour',
        creeLe: new Date().toISOString(),
        auteur: { utilisateurId, pseudo: 'x' },
      });
      await service.notifierMessage(message(auteur.id));
      await service.notifierMessage(message(auteur.id));
      // Tous les téléphones du membre, une seule fois.
      expect(destinataires().map((d) => d.sort())).toEqual([[ami.jeton, second].sort()]);
      // La réponse de l'ami prévient l'auteur, qui n'avait encore rien reçu.
      await service.notifierMessage(message(ami.id));
      expect(destinataires().at(-1)).toEqual([auteur.jeton]);
      // Une dépense n'est jamais retenue par les messages.
      await service.notifierGroupe({ type: 'depense', groupeId: g }, [auteur.id]);
      expect(envoyeur.envois).toHaveLength(3);
      horloge += DELAI_ENTRE_MESSAGES_MS;
      await service.notifierMessage(message(auteur.id));
      expect(envoyeur.envois).toHaveLength(4);
    });

    it('message refusé (non-membre) : personne n’est prévenu', async () => {
      const { ami, auteur, g } = await groupeAvecTelephones();
      const intrus = await utilisateur();
      await ecrire(intrus.acces, g, { contenu: 'Bonjour' }).expect(403);
      await ecrire(auteur.acces, g, { contenu: 'Bonjour' }).expect(201);
      await expect.poll(destinataires).toEqual([[ami.jeton]]);
    });

    it('Expo injoignable : le message est envoyé quand même', async () => {
      const { auteur, g } = await groupeAvecTelephones();
      envoyeur.panne = true;
      envoyeur.tentatives = 0;
      try {
        await ecrire(auteur.acces, g, { contenu: 'Bonjour' }).expect(201);
        await expect.poll(() => envoyeur.tentatives).toBe(1);
      } finally {
        envoyeur.panne = false;
      }
    });
  });
});
