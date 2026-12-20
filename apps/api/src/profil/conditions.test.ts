// Tests des conditions d'utilisation (T15.8) : page publique, acceptation à la création du compte
// (version et date), nouvelle acceptation quand la version change. Base de test pour l'acceptation.
import { createHash, randomUUID } from 'node:crypto';

import type { Express } from 'express';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import {
  CHEMIN_CONDITIONS,
  CODE_CONDITIONS_A_ACCEPTER,
  CODE_CONDITIONS_PERIMEES,
  CONDITIONS_UTILISATION,
  type ExportDonnees,
  type UtilisateurConnecte,
} from '@allonzy/shared';

import { creerApplication } from '../application';
import { JetonsAcces } from '../auth/jetons';
import { routesAuth } from '../auth/routes';
import { ServiceAuth } from '../auth/service';
import type { PrismaClient } from '../base';
import type { CorpsErreur } from '../erreurs';
import { routesGroupes } from '../groupes/routes';
import { ServiceGroupes } from '../groupes/service';
import { creerJournal } from '../journal';
import { preparerBaseDeTest, urlDeTest } from '../test/base-de-test';
import { exigerConditions } from './conditions';
import { pagesLegales } from './pages-legales';
import { routesProfil } from './routes';
import { ServiceProfil } from './service';

const url = urlDeTest();
const SECRET = 'secret-de-test-'.padEnd(48, 'x');
const code = (res: { body: unknown }) => (res.body as CorpsErreur).erreur.code;
const journal = creerJournal({ LOG_LEVEL: 'silent' });
const VERSION = CONDITIONS_UTILISATION.version;

describe('page publique des conditions d’utilisation', () => {
  const app = creerApplication(journal, undefined, { pages: pagesLegales() });

  it('sert le texte des conditions en HTML, sans connexion', async () => {
    const res = await request(app).get(CHEMIN_CONDITIONS).expect(200);
    expect(res.headers['content-type']).toMatch(/^text\/html/);
    expect(res.text).toContain('<h1>Conditions d’utilisation</h1>');
    for (const { titre } of CONDITIONS_UTILISATION.sections) {
      expect(res.text).toContain(`<h2>${titre}</h2>`);
    }
    expect(res.text).toContain(CONDITIONS_UTILISATION.misAJourLe);
  });

  it('couvre les sujets exigés : objet, compte, contenus, modération, responsabilité, résiliation', () => {
    const titres = CONDITIONS_UTILISATION.sections.map((s) => s.titre).join(' ');
    for (const sujet of [
      'Objet',
      'compte',
      'contenus',
      'Modération',
      'Responsabilité',
      'Résiliation',
    ]) {
      expect(titres).toContain(sujet);
    }
  });
});

describe('version des conditions', () => {
  it('change quand le texte change', () => {
    // Ce test échoue si le texte change : augmenter `version` et `misAJourLe` (chaque
    // utilisateur devra accepter la nouvelle version), puis reporter ici la nouvelle empreinte.
    const empreinte = createHash('sha256')
      .update(JSON.stringify(CONDITIONS_UTILISATION.sections))
      .digest('hex')
      .slice(0, 16);
    expect({ version: VERSION, empreinte }).toEqual({ version: 1, empreinte: '55b8ce2ac0c21123' });
  });
});

describe.skipIf(!url)('acceptation des conditions (allonzy_test)', () => {
  let prisma: PrismaClient;
  let app: Express;
  const jetonsAcces = new JetonsAcces(SECRET);
  const prefixe = `cgu-${randomUUID().slice(0, 8)}`;
  const ids: string[] = [];
  let compteur = 0;

  beforeAll(() => {
    prisma = preparerBaseDeTest(url);
    app = creerApplication(journal, (api) => {
      api.use(
        '/auth',
        routesAuth(new ServiceAuth({ prisma, jetonsAcces, coutBcrypt: 4 }), jetonsAcces),
      );
      api.use('/profil', routesProfil(new ServiceProfil(prisma), jetonsAcces, 1000));
      api.use(exigerConditions(prisma, jetonsAcces));
      api.use('/groupes', routesGroupes(new ServiceGroupes(prisma), prisma, jetonsAcces));
    });
  }, 60_000);

  afterAll(async () => {
    await prisma.utilisateur.deleteMany({ where: { id: { in: ids } } });
    await prisma.$disconnect();
  });

  /** Nouveau compte, tel que l'inscription (e-mail, Google ou Apple) le crée : rien d'accepté. */
  async function inscrire() {
    compteur += 1;
    const pseudo = `${prefixe}-${String(compteur)}`;
    const u = await prisma.utilisateur.create({
      data: { email: `${pseudo}@exemple.test`, pseudo, pseudoCle: pseudo },
      select: { id: true },
    });
    ids.push(u.id);
    return { id: u.id, jeton: await jetonsAcces.signer(u.id) };
  }

  async function lireMoi(jeton: string): Promise<UtilisateurConnecte> {
    const res = await request(app)
      .get('/api/v1/auth/moi')
      .set('Authorization', `Bearer ${jeton}`)
      .expect(200);
    return res.body as UtilisateurConnecte;
  }

  const accepter = (jeton: string, corps: object) =>
    request(app)
      .post('/api/v1/profil/conditions')
      .set('Authorization', `Bearer ${jeton}`)
      .send(corps);

  it('un nouveau compte doit accepter ; version et date sont enregistrées', async () => {
    const { id, jeton } = await inscrire();
    expect(await lireMoi(jeton)).toMatchObject({ conditionsAcceptees: false });

    const avant = Date.now();
    await accepter(jeton, { version: VERSION }).expect(204);

    expect(await lireMoi(jeton)).toMatchObject({ conditionsAcceptees: true });
    const ligne = await prisma.utilisateur.findUniqueOrThrow({
      where: { id },
      select: { conditionsVersion: true, conditionsAccepteesLe: true },
    });
    expect(ligne.conditionsVersion).toBe(VERSION);
    expect(ligne.conditionsAccepteesLe?.getTime()).toBeGreaterThanOrEqual(avant - 1000);

    const exp = await request(app)
      .get('/api/v1/profil/export')
      .set('Authorization', `Bearer ${jeton}`)
      .expect(200);
    expect((JSON.parse(exp.text) as ExportDonnees).compte.conditions).toEqual({
      version: VERSION,
      accepteesLe: ligne.conditionsAccepteesLe?.toISOString(),
    });
  });

  it('demande une nouvelle acceptation quand la version en vigueur change', async () => {
    const { id, jeton } = await inscrire();
    // Acceptation d'une version antérieure : elle ne vaut plus pour la version en vigueur.
    await prisma.utilisateur.update({
      where: { id },
      data: { conditionsVersion: VERSION - 1, conditionsAccepteesLe: new Date('2026-01-01') },
    });
    expect(await lireMoi(jeton)).toMatchObject({ conditionsAcceptees: false });
    await accepter(jeton, { version: VERSION }).expect(204);
    expect(await lireMoi(jeton)).toMatchObject({ conditionsAcceptees: true });
  });

  it('refuse une autre version que celle en vigueur (app pas à jour)', async () => {
    const { jeton } = await inscrire();
    for (const version of [VERSION - 1, VERSION + 1]) {
      const res = await accepter(jeton, { version: version > 0 ? version : VERSION + 2 });
      expect(res.status).toBe(409);
      expect(code(res)).toBe(CODE_CONDITIONS_PERIMEES);
    }
    expect(await lireMoi(jeton)).toMatchObject({ conditionsAcceptees: false });
  });

  it('refuse un corps invalide et un appel sans connexion', async () => {
    const { jeton } = await inscrire();
    for (const corps of [{}, { version: '1' }, { version: 1.5 }, { version: VERSION, extra: 1 }]) {
      const res = await accepter(jeton, corps);
      expect(res.status).toBe(400);
    }
    await request(app).post('/api/v1/profil/conditions').send({ version: VERSION }).expect(401);
  });

  it('refuse un compte supprimé', async () => {
    const { id, jeton } = await inscrire();
    await prisma.utilisateur.update({ where: { id }, data: { supprimeLe: new Date() } });
    const res = await accepter(jeton, { version: VERSION });
    expect(res.status).toBe(401);
  });

  it('garde la date de la première acceptation si la même version est réacceptée', async () => {
    const { id, jeton } = await inscrire();
    await accepter(jeton, { version: VERSION }).expect(204);
    const premiere = await prisma.utilisateur.findUniqueOrThrow({
      where: { id },
      select: { conditionsAccepteesLe: true },
    });
    await accepter(jeton, { version: VERSION }).expect(204);
    const seconde = await prisma.utilisateur.findUniqueOrThrow({
      where: { id },
      select: { conditionsAccepteesLe: true },
    });
    expect(seconde.conditionsAccepteesLe).toEqual(premiere.conditionsAccepteesLe);
  });

  it('l’API refuse les autres routes tant que les conditions ne sont pas acceptées', async () => {
    const { jeton } = await inscrire();
    const groupes = () =>
      request(app).get('/api/v1/groupes').set('Authorization', `Bearer ${jeton}`);
    const refus = await groupes();
    expect(refus.status).toBe(403);
    expect(code(refus)).toBe(CODE_CONDITIONS_A_ACCEPTER);
    // Le profil et le compte restent accessibles : lire, exporter, accepter.
    await request(app).get('/api/v1/profil').set('Authorization', `Bearer ${jeton}`).expect(200);
    await accepter(jeton, { version: VERSION }).expect(204);
    await groupes().expect(200);
  });

  it('sans jeton valide, le contrôle laisse la route répondre 401', async () => {
    await request(app).get('/api/v1/groupes').expect(401);
    await request(app)
      .get('/api/v1/groupes')
      .set('Authorization', 'Bearer jeton-invalide')
      .expect(401);
  });
});
