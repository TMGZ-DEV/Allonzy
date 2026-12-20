// Tests de la création du profil (T01.1) sur la base de test (voir test/base-de-test.ts).
import { randomUUID } from 'node:crypto';

import type { Express } from 'express';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import type { JetonsSession, Profil, UtilisateurConnecte } from '@allonzy/shared';

import { creerApplication } from '../application';
import { JetonsAcces } from '../auth/jetons';
import { LIMITES_PAR_DEFAUT, routesAuth } from '../auth/routes';
import { ServiceAuth } from '../auth/service';
import type { PrismaClient } from '../base';
import type { CorpsErreur } from '../erreurs';
import { creerJournal } from '../journal';
import { preparerBaseDeTest, urlDeTest } from '../test/base-de-test';
import { routesProfil } from './routes';
import { ServiceProfil } from './service';

const url = urlDeTest();
const SECRET = 'secret-de-test-'.padEnd(48, 'x');
const MOT_DE_PASSE = 'motdepasse-solide';

const erreur = (res: { body: unknown }) => (res.body as CorpsErreur).erreur;

describe.skipIf(!url)('création du profil (allonzy_test)', () => {
  let prisma: PrismaClient;
  let app: Express;
  const prefixe = `profil-${randomUUID().slice(0, 8)}`;
  // Pseudos propres à cette exécution : 8 caractères hexadécimaux + suffixe.
  const marque = randomUUID().slice(0, 8);
  let compteur = 0;

  beforeAll(() => {
    prisma = preparerBaseDeTest(url);
    const jetonsAcces = new JetonsAcces(SECRET);
    const service = new ServiceAuth({ prisma, jetonsAcces, coutBcrypt: 4 });
    app = creerApplication(creerJournal({ LOG_LEVEL: 'silent' }), (api) => {
      api.use(
        '/auth',
        routesAuth(service, jetonsAcces, { ...LIMITES_PAR_DEFAUT, inscriptionParIp: 1000 }),
      );
      api.use('/profil', routesProfil(new ServiceProfil(prisma), jetonsAcces, 1000));
    });
  }, 60_000);

  afterAll(async () => {
    await prisma.utilisateur.deleteMany({ where: { email: { startsWith: prefixe } } });
    await prisma.$disconnect();
  });

  /** Inscrit puis connecte un nouveau compte ; rend son jeton d'accès. */
  async function nouveauCompte(): Promise<string> {
    compteur += 1;
    const email = `${prefixe}-${String(compteur)}@exemple.test`;
    await request(app)
      .post('/api/v1/auth/inscription')
      .send({ email, motDePasse: MOT_DE_PASSE })
      .expect(202);
    const res = await request(app)
      .post('/api/v1/auth/connexion')
      .send({ email, motDePasse: MOT_DE_PASSE })
      .expect(200);
    return (res.body as JetonsSession).jetonAcces;
  }

  const creer = (jeton: string, corps: object) =>
    request(app).post('/api/v1/profil').set('Authorization', `Bearer ${jeton}`).send(corps);
  const moi = async (jeton: string) =>
    (await request(app).get('/api/v1/auth/moi').set('Authorization', `Bearer ${jeton}`).expect(200))
      .body as UtilisateurConnecte;

  it('après l’inscription, le profil n’est pas encore créé', async () => {
    const jeton = await nouveauCompte();
    expect(await moi(jeton)).toMatchObject({ profilCree: false, prenom: null, bio: null });
  });

  it('enregistre le profil et le renvoie dans /auth/moi', async () => {
    const jeton = await nouveauCompte();
    const pseudo = `Zoé_${marque}`;
    const res = await creer(jeton, { pseudo, prenom: ' Zoé ', bio: 'Toujours partante.' }).expect(
      201,
    );
    expect(res.body as Profil).toEqual({
      pseudo,
      prenom: 'Zoé',
      bio: 'Toujours partante.',
      centresInteret: [],
      paysVisites: 0,
      voyages: 0,
    });
    expect(await moi(jeton)).toMatchObject({
      pseudo,
      prenom: 'Zoé',
      bio: 'Toujours partante.',
      profilCree: true,
    });
  });

  it('accepte un profil avec le seul pseudo', async () => {
    const jeton = await nouveauCompte();
    const res = await creer(jeton, { pseudo: `seul-${marque}` }).expect(201);
    expect(res.body as Profil).toEqual({
      pseudo: `seul-${marque}`,
      prenom: null,
      bio: null,
      centresInteret: [],
      paysVisites: 0,
      voyages: 0,
    });
  });

  it('refuse un pseudo déjà pris, sans tenir compte des majuscules', async () => {
    const pseudo = `pris_${marque}`;
    await creer(await nouveauCompte(), { pseudo }).expect(201);
    const jeton = await nouveauCompte();
    const res = await creer(jeton, { pseudo: pseudo.toUpperCase() }).expect(409);
    expect(erreur(res).code).toBe('PSEUDO_PRIS');
    expect(erreur(res).message).toBe('Ce pseudo est déjà pris, choisis-en un autre.');
    expect(await moi(jeton)).toMatchObject({ profilCree: false });
  });

  it('compare les majuscules accentuées comme la base (unicité et contrainte)', async () => {
    const pseudo = `éloïse_${marque}`;
    await creer(await nouveauCompte(), { pseudo }).expect(201);
    const res = await creer(await nouveauCompte(), { pseudo: pseudo.toUpperCase() }).expect(409);
    expect(erreur(res).code).toBe('PSEUDO_PRIS');
  });

  it('refuse la création à un compte supprimé', async () => {
    const jeton = await nouveauCompte();
    const { id } = await moi(jeton);
    await prisma.utilisateur.update({ where: { id }, data: { supprimeLe: new Date() } });
    const res = await creer(jeton, { pseudo: `parti-${marque}` }).expect(401);
    expect(erreur(res).code).toBe('SESSION_INVALIDE');
  });

  it('refuse une deuxième création (la modification relève de T01.6)', async () => {
    const jeton = await nouveauCompte();
    await creer(jeton, { pseudo: `une-${marque}` }).expect(201);
    const res = await creer(jeton, { pseudo: `deux-${marque}` }).expect(409);
    expect(erreur(res).code).toBe('PROFIL_DEJA_CREE');
    expect(await moi(jeton)).toMatchObject({ pseudo: `une-${marque}` });
  });

  it('refuse les entrées invalides côté serveur', async () => {
    const jeton = await nouveauCompte();
    for (const corps of [
      {},
      { pseudo: 'ab' },
      { pseudo: 'a'.repeat(31) },
      { pseudo: 'ana b' },
      { pseudo: `ok-${marque}`, prenom: 'a'.repeat(51) },
      { pseudo: `ok-${marque}`, bio: 'a'.repeat(161) },
      { pseudo: `ok-${marque}`, profilCreeLe: null },
      { pseudo: `ok-${marque}`, email: 'autre@exemple.test' },
    ]) {
      const res = await creer(jeton, corps).expect(400);
      expect(erreur(res).code).toBe('ENTREE_INVALIDE');
    }
    expect(await moi(jeton)).toMatchObject({ profilCree: false });
  });

  it('limite le nombre d’essais de création', async () => {
    const jetonsAcces = new JetonsAcces(SECRET);
    const limitee = creerApplication(creerJournal({ LOG_LEVEL: 'silent' }), (api) => {
      api.use('/profil', routesProfil(new ServiceProfil(prisma), jetonsAcces, 1));
    });
    const jeton = await nouveauCompte();
    const envoi = () =>
      request(limitee)
        .post('/api/v1/profil')
        .set('Authorization', `Bearer ${jeton}`)
        .send({ pseudo: 'ab' });
    await envoi().expect(400);
    const res = await envoi().expect(429);
    expect(erreur(res).code).toBe('TROP_DE_TENTATIVES');
  });

  it('exige d’être connecté', async () => {
    const res = await request(app)
      .post('/api/v1/profil')
      .send({ pseudo: `x-${marque}` });
    expect(res.status).toBe(401);
    expect(erreur(res).code).toBe('NON_AUTHENTIFIE');
  });
});
