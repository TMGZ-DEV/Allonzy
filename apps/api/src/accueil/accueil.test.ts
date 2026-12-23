// Tests de l'accueil d'un groupe (mot, non lus, nouvelles photos) sur la base de test.
import { randomUUID } from 'node:crypto';

import type { AccueilGroupe } from '@allonzy/shared';
import type { Express } from 'express';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { creerApplication } from '../application';
import { JetonsAcces } from '../auth/jetons';
import { type PrismaClient, RoleMembre } from '../base';
import { creerJournal } from '../journal';
import { preparerBaseDeTest, urlDeTest } from '../test/base-de-test';
import { routesAccueil } from './routes';
import { ServiceAccueil } from './service';

const url = urlDeTest();
const SECRET = 'secret-de-test-'.padEnd(48, 'x');

interface Compte {
  id: string;
  jeton: string;
}

describe.skipIf(!url)('accueil du groupe (allonzy_test)', () => {
  let prisma: PrismaClient;
  let app: Express;
  let groupeId: string;
  let lea: Compte;
  let hugo: Compte;
  let parti: Compte;
  let etranger: Compte;
  const jetonsAcces = new JetonsAcces(SECRET);
  const prefixe = `accueil-${randomUUID().slice(0, 8)}`;
  const surMotModifie = vi.fn();

  async function compte(nom: string): Promise<Compte> {
    const pseudo = `${prefixe}-${nom}`;
    const u = await prisma.utilisateur.create({
      data: { pseudo, pseudoCle: pseudo, profilCreeLe: new Date() },
      select: { id: true },
    });
    return { id: u.id, jeton: await jetonsAcces.signer(u.id) };
  }

  const lire = (c: Compte) =>
    request(app).get(`/api/v1/groupes/${groupeId}/accueil`).auth(c.jeton, { type: 'bearer' });
  const mettre = (c: Compte, chemin: 'vu' | 'mot', corps: object) =>
    request(app)
      .put(`/api/v1/groupes/${groupeId}/${chemin}`)
      .auth(c.jeton, { type: 'bearer' })
      .send(corps);

  beforeAll(async () => {
    prisma = preparerBaseDeTest(url);
    app = creerApplication(creerJournal({ LOG_LEVEL: 'silent' }), (api) => {
      api.use(routesAccueil(new ServiceAccueil(prisma, { surMotModifie }), prisma, jetonsAcces));
    });
    lea = await compte('lea');
    hugo = await compte('hugo');
    parti = await compte('parti');
    etranger = await compte('etranger');
  }, 60_000);

  beforeEach(async () => {
    surMotModifie.mockClear();
    const hier = new Date(Date.now() - 24 * 3600 * 1000);
    const vu = { rejointLe: hier, messagesVusLe: hier, photosVuesLe: hier };
    const g = await prisma.groupe.create({
      data: {
        nom: `${prefixe} Lisbonne`,
        paysCode: 'PT',
        devise: 'EUR',
        dateDebut: new Date('2027-04-12'),
        dateFin: new Date('2027-04-19'),
        membres: {
          create: [
            { utilisateurId: lea.id, role: RoleMembre.ADMIN, ...vu },
            { utilisateurId: hugo.id, ...vu },
            { utilisateurId: parti.id, ...vu, partiLe: new Date() },
          ],
        },
      },
      select: { id: true },
    });
    groupeId = g.id;
  });

  afterAll(async () => {
    await prisma.groupe.deleteMany({ where: { nom: { startsWith: prefixe } } });
    await prisma.utilisateur.deleteMany({ where: { pseudoCle: { startsWith: prefixe } } });
    await prisma.$disconnect();
  });

  it('compte les messages et les photos des autres, jamais les siens', async () => {
    await prisma.message.createMany({
      data: [
        { groupeId, auteurId: hugo.id, contenu: 'Un' },
        { groupeId, auteurId: hugo.id, contenu: 'Deux' },
        { groupeId, auteurId: lea.id, contenu: 'Trois' },
      ],
    });
    await prisma.photo.createMany({
      data: [hugo.id, lea.id].map((auteurId) => ({
        groupeId,
        auteurId,
        cle: `${prefixe}/${randomUUID()}.jpg`,
        type: 'image/jpeg',
        taille: 10,
      })),
    });

    expect((await lire(lea)).body as AccueilGroupe).toEqual({
      mot: null,
      messagesNonLus: 2,
      photos: 2,
      nouvellesPhotos: 1,
    });
    expect((await lire(hugo)).body).toMatchObject({ messagesNonLus: 1, nouvellesPhotos: 1 });
  });

  it('« vu » remet à zéro le compteur demandé, pour ce membre seulement', async () => {
    await prisma.message.create({ data: { groupeId, auteurId: hugo.id, contenu: 'Coucou' } });
    await prisma.photo.create({
      data: {
        groupeId,
        auteurId: hugo.id,
        cle: `${prefixe}/${randomUUID()}.jpg`,
        type: 'image/jpeg',
        taille: 10,
      },
    });
    await prisma.message.create({ data: { groupeId, auteurId: lea.id, contenu: 'Salut' } });

    await mettre(lea, 'vu', { quoi: 'messages' }).expect(204);
    expect((await lire(lea)).body).toMatchObject({ messagesNonLus: 0, nouvellesPhotos: 1 });
    expect((await lire(hugo)).body).toMatchObject({ messagesNonLus: 1 });

    await mettre(lea, 'vu', { quoi: 'photos' }).expect(204);
    expect((await lire(lea)).body).toMatchObject({ photos: 1, nouvellesPhotos: 0 });
    await mettre(lea, 'vu', { quoi: 'tout' }).expect(400);
  });

  it('tout membre change le mot, vu par tous ; vide, le mot par défaut revient', async () => {
    const change = await mettre(hugo, 'mot', { mot: '  vamos !  ' }).expect(200);
    // La réponse est l'accueil à jour : l'app n'attend pas le temps réel.
    expect(change.body).toEqual((await lire(hugo)).body);
    expect((await lire(lea)).body).toMatchObject({ mot: 'vamos !' });
    expect(surMotModifie).toHaveBeenCalledWith(groupeId);

    await mettre(lea, 'mot', { mot: '' }).expect(200);
    expect((await lire(hugo)).body).toMatchObject({ mot: null });
  });

  it('refuse un mot trop long ou un champ inconnu', async () => {
    await mettre(lea, 'mot', { mot: 'x'.repeat(21) }).expect(400);
    await mettre(lea, 'mot', { mot: 'ok', nom: 'Autre' }).expect(400);
    await mettre(lea, 'mot', { mot: 'deux\nlignes' }).expect(400);
    await mettre(lea, 'mot', { mot: 'sens \u202Einverse' }).expect(400);
    expect(surMotModifie).not.toHaveBeenCalled();
  });

  it('refuse un non-membre, un membre parti et une requête sans jeton', async () => {
    for (const c of [etranger, parti]) {
      await lire(c).expect(403);
      await mettre(c, 'vu', { quoi: 'messages' }).expect(403);
      await mettre(c, 'mot', { mot: 'coucou' }).expect(403);
    }
    await request(app).get(`/api/v1/groupes/${groupeId}/accueil`).expect(401);
  });
});
