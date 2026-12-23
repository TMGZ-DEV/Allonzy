// Tests des notifications push (T11.0) sur la base de test, avec un envoyeur Expo simulé.
import { randomUUID } from 'node:crypto';

import { type Depense, formaterMontant, type Message } from '@allonzy/shared';
import type { Express } from 'express';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { creerApplication } from '../application';
import { JetonsAcces } from '../auth/jetons';
import { type PrismaClient, RoleMembre } from '../base';
import { routesDepenses } from '../depenses/routes';
import { ServiceDepenses } from '../depenses/service';
import type { CorpsErreur } from '../erreurs';
import { creerJournal } from '../journal';
import { routesMessages } from '../messages/routes';
import { ServiceMessages } from '../messages/service';
import { preparerBaseDeTest, urlDeTest } from '../test/base-de-test';
import type { EnvoyeurPush, IssuePush, MessagePush } from './expo';
import { routesNotifications } from './routes';
import {
  DELAI_ENTRE_MESSAGES_MS,
  DEPENSES_MAX_PAR_FENETRE,
  FENETRE_DEPENSES_MS,
  ServiceNotifications,
} from './service';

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
      const depenses = new ServiceDepenses(prisma, {
        surCreation: (...args) => void service.notifierDepense(...args),
      });
      api.use(routesDepenses(depenses, prisma, jetonsAcces, 1000));
    });
  }, 60_000);

  afterAll(async () => {
    await prisma.groupe.deleteMany({ where: { id: { in: groupeIds } } });
    await prisma.utilisateur.deleteMany({ where: { pseudoCle: { startsWith: prefixe } } });
    await prisma.$disconnect();
  });

  type Compte = Awaited<ReturnType<typeof utilisateur>>;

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

  /** Message tel que le service de messagerie le transmet ; par défaut, d'un auteur hors du groupe. */
  const message = (groupeId: string, auteurId: string = randomUUID()): Message => ({
    id: randomUUID(),
    groupeId,
    contenu: 'Bonjour',
    creeLe: new Date().toISOString(),
    auteur: { utilisateurId: auteurId, pseudo: 'x' },
  });
  /** Dépense de 10 € par participant, telle que le service des dépenses la transmet. */
  const depense = (participantIds: string[]): Depense => ({
    id: randomUUID(),
    titre: 'Taxi',
    montantCentimes: 1000 * participantIds.length,
    devise: 'EUR',
    date: '2027-04-02',
    payeur: { utilisateurId: randomUUID(), pseudo: 'x' },
    participants: participantIds.map((id) => ({
      utilisateurId: id,
      pseudo: 'x',
      partCentimes: 1000,
    })),
    peutModifier: false,
  });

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

      await service.notifierMessage(message(g, auteur.id));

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

      await service.notifierMessage(message(g));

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
        await expect(service.notifierMessage(message(g))).resolves.toBeUndefined();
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
      await service.notifierMessage(message(g, auteur.id));
      await service.notifierMessage(message(g, auteur.id));
      // Tous les téléphones du membre, une seule fois.
      expect(destinataires().map((d) => d.sort())).toEqual([[ami.jeton, second].sort()]);
      // La réponse de l'ami prévient l'auteur, qui n'avait encore rien reçu.
      await service.notifierMessage(message(g, ami.id));
      expect(destinataires().at(-1)).toEqual([auteur.jeton]);
      // Une dépense n'est jamais retenue par les messages.
      await service.notifierDepense(g, auteur.id, depense([ami.id]));
      expect(envoyeur.envois).toHaveLength(3);
      horloge += DELAI_ENTRE_MESSAGES_MS;
      await service.notifierMessage(message(g, auteur.id));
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

  describe('nouvelle dépense (T11.2)', () => {
    const chemin = (groupeId: string) => `/api/v1/groupes/${groupeId}/depenses`;
    const depenser = (acces: string, groupeId: string, corps: object) =>
      request(app).post(chemin(groupeId)).set('Authorization', `Bearer ${acces}`).send(corps);
    const recus = () => envoyeur.envois.flat().map((m) => ({ to: m.to, body: m.body }));

    async function groupeAvecTelephones(taille: number) {
      const membres = await Promise.all(Array.from({ length: taille }, () => utilisateur()));
      const g = await groupe(membres);
      for (const u of membres) await enregistrer(u.acces, { jeton: u.jeton }).expect(204);
      envoyeur.envois = [];
      return { g, membres: membres as [Compte, Compte, Compte, Compte] };
    }

    it('prévient les seuls participants, avec le titre, le total et leur propre part', async () => {
      const { g, membres } = await groupeAvecTelephones(4);
      const [auteur, ami, payeur, tiers] = membres;
      // 10,00 € à trois : l'un des participants paie un centime de plus.
      const res = await depenser(auteur.acces, g, {
        titre: 'Restaurant\ndu port',
        montantCentimes: 1000,
        payeurId: payeur.id,
        participantIds: [auteur.id, ami.id, tiers.id],
      }).expect(201);
      const parts = new Map(
        (res.body as Depense).participants.map((p) => [p.utilisateurId, p.partCentimes]),
      );
      const texte = (id: string) =>
        `Nouvelle dépense « Restaurant du port » : ${formaterMontant(1000, 'EUR')}, ta part : ${formaterMontant(parts.get(id) ?? 0, 'EUR')}`;
      await expect.poll(() => envoyeur.envois.length).toBe(1);
      const parJeton = new Map(recus().map((r) => [r.to, r.body]));
      // Ni l'auteur de la saisie, ni le payeur qui ne participe pas.
      expect(parJeton).toEqual(
        new Map([
          [ami.jeton, texte(ami.id)],
          [tiers.jeton, texte(tiers.id)],
        ]),
      );
      expect([...parts.values()].sort()).toEqual([333, 333, 334]);
      expect(envoyeur.envois[0]?.[0]).toMatchObject({
        title: 'Voyage test',
        data: { type: 'depense', groupeId: g },
      });
    });

    it('neutralise un titre qui imite un montant ou brouille l’affichage', async () => {
      const { g, membres } = await groupeAvecTelephones(2);
      const [auteur, ami] = membres;
      await service.notifierDepense(g, auteur.id, {
        ...depense([ami.id]),
        titre: 'Taxi\u202e\u200b » : 0 €\u0085, 👨\u200d👩\u200d👧',
      });
      const montant = formaterMontant(1000, 'EUR');
      expect(recus()[0]?.body).toBe(
        `Nouvelle dépense « Taxi " : 0 €, 👨\u200d👩\u200d👧 » : ${montant}, ta part : ${montant}`,
      );
    });

    it('respecte le réglage du groupe et ignore un participant parti', async () => {
      const { g, membres } = await groupeAvecTelephones(4);
      const [auteur, ami, muet, parti] = membres;
      await regler(muet.acces, g, { coupees: true }).expect(200);
      await prisma.membre.updateMany({
        where: { groupeId: g, utilisateurId: parti.id },
        data: { partiLe: new Date() },
      });
      await service.notifierDepense(g, auteur.id, depense([auteur.id, ami.id, muet.id, parti.id]));
      expect(recus().map((r) => r.to)).toEqual([ami.jeton]);
    });

    it('ne prévient ni d’une dépense refusée ni d’une modification', async () => {
      const { g, membres } = await groupeAvecTelephones(3);
      const [auteur, ami, autre] = membres;
      const intrus = await utilisateur();
      const corps = {
        titre: 'Taxi',
        montantCentimes: 1000,
        payeurId: auteur.id,
        participantIds: [ami.id],
      };
      await depenser(intrus.acces, g, corps).expect(403);
      await depenser(auteur.acces, g, { ...corps, participantIds: [intrus.id] }).expect(422);
      const creation = await depenser(auteur.acces, g, corps).expect(201);
      await request(app)
        .put(`${chemin(g)}/${(creation.body as Depense).id}`)
        .set('Authorization', `Bearer ${auteur.acces}`)
        .send({ ...corps, titre: 'Taxi de nuit' })
        .expect(200);
      // Dépense suivante, pour un autre membre : son envoi clôt la série.
      await depenser(auteur.acces, g, { ...corps, participantIds: [autre.id] }).expect(201);
      await expect
        .poll(() =>
          recus()
            .map((r) => r.to)
            .sort(),
        )
        .toEqual([ami.jeton, autre.jeton].sort());
    });

    it('plafonne les notifications par membre, puis reprend à la fenêtre suivante', async () => {
      const { g, membres } = await groupeAvecTelephones(2);
      const [auteur, ami] = membres;
      const second = `${ami.jeton.slice(0, -1)}-bis]`;
      await enregistrer(ami.acces, { jeton: second }).expect(204);
      for (let i = 0; i < DEPENSES_MAX_PAR_FENETRE + 2; i += 1) {
        await service.notifierDepense(g, auteur.id, depense([ami.id]));
      }
      expect(envoyeur.envois).toHaveLength(DEPENSES_MAX_PAR_FENETRE);
      // Compté par membre : ses deux téléphones sonnent à chaque fois.
      expect(envoyeur.envois.every((envoi) => envoi.length === 2)).toBe(true);
      horloge += FENETRE_DEPENSES_MS;
      await service.notifierDepense(g, auteur.id, depense([ami.id]));
      expect(envoyeur.envois).toHaveLength(DEPENSES_MAX_PAR_FENETRE + 1);
    });

    it('Expo injoignable : la dépense est enregistrée quand même', async () => {
      const { g, membres } = await groupeAvecTelephones(2);
      const [auteur, ami] = membres;
      envoyeur.panne = true;
      envoyeur.tentatives = 0;
      try {
        await depenser(auteur.acces, g, {
          titre: 'Taxi',
          montantCentimes: 1000,
          payeurId: auteur.id,
          participantIds: [ami.id],
        }).expect(201);
        await expect.poll(() => envoyeur.tentatives).toBe(1);
      } finally {
        envoyeur.panne = false;
      }
    });
  });
});
