// Page de repli des liens d'invitation et fichiers d'association de domaine (sans base).
import request from 'supertest';
import { describe, expect, it } from 'vitest';

import { creerApplication } from '../application';
import { creerJournal } from '../journal';
import { pagesInvitation } from './pages';

const journal = creerJournal({ LOG_LEVEL: 'silent' });
const CODE = 'abcdefghijklmnopqrstuv';
const EMPREINTE = Array.from({ length: 32 }, () => 'AB').join(':');

describe('pages publiques des invitations', () => {
  const app = creerApplication(journal, undefined, {
    pages: pagesInvitation({ appleTeamId: 'ABCDE12345', empreintesAndroid: [EMPREINTE] }),
  });

  it('la page de repli invite à installer l’app et propose de l’ouvrir', async () => {
    const res = await request(app).get(`/invitation/${CODE}`).expect(200);
    expect(res.type).toBe('text/html');
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.text).toContain('Installe l’application Allonzy');
    expect(res.text).toContain(`href="allonzy://invitation/${CODE}"`);
  });

  it('un code mal formé n’est jamais recopié dans la page', async () => {
    const res = await request(app).get('/invitation/%3Cscript%3Ealert(1)%3C%2Fscript%3E');
    expect(res.status).toBe(404);
    expect(res.text).not.toContain('<script');
    expect(res.text).toContain('invalide');
  });

  it('sert apple-app-site-association pour les chemins d’invitation', async () => {
    const res = await request(app).get('/.well-known/apple-app-site-association').expect(200);
    expect(res.type).toBe('application/json');
    expect(res.body).toEqual({
      applinks: {
        details: [
          { appIDs: ['ABCDE12345.com.tmgz.allonzy'], components: [{ '/': '/invitation/*' }] },
        ],
      },
    });
  });

  it('sert assetlinks.json avec les empreintes Android', async () => {
    const res = await request(app).get('/.well-known/assetlinks.json').expect(200);
    expect(res.body).toEqual([
      {
        relation: ['delegate_permission/common.handle_all_urls'],
        target: {
          namespace: 'android_app',
          package_name: 'com.tmgz.allonzy',
          sha256_cert_fingerprints: [EMPREINTE],
        },
      },
    ]);
  });

  it('sans configuration, les fichiers d’association n’existent pas', async () => {
    const sans = creerApplication(journal, undefined, { pages: pagesInvitation() });
    await request(sans).get('/.well-known/apple-app-site-association').expect(404);
    await request(sans).get('/.well-known/assetlinks.json').expect(404);
  });
});
