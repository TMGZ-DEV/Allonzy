import { describe, expect, it } from '@jest/globals';

import configExpo, {
  fichierFirebase,
  identifiantsGoogle,
  liensUniversels,
  resoudreUrlApi,
  schemasApp,
  URLS_API,
} from '../../app.config';
import { lireConfigGoogle, lireUrlApi, URL_API } from '.';

describe('Adresse de l’API par environnement', () => {
  it('vise le serveur de développement par défaut', () => {
    expect(resoudreUrlApi({})).toBe(URLS_API.dev);
    expect(resoudreUrlApi({ APP_ENV: 'dev' })).toBe(URLS_API.dev);
  });

  it('vise l’API locale avec APP_ENV=local', () => {
    expect(resoudreUrlApi({ APP_ENV: 'local' })).toBe(URLS_API.local);
  });

  it('préfère ALLONZY_API_URL quand elle est donnée', () => {
    const url = 'http://192.168.1.10:3000/api/v1';
    expect(resoudreUrlApi({ APP_ENV: 'local', ALLONZY_API_URL: url })).toBe(url);
  });

  it('prend le défaut si APP_ENV est vide', () => {
    expect(resoudreUrlApi({ APP_ENV: '' })).toBe(URLS_API.dev);
  });

  it('refuse un environnement inconnu, y compris une clé héritée', () => {
    expect(() => resoudreUrlApi({ APP_ENV: 'prod' })).toThrow('APP_ENV inconnu');
    expect(() => resoudreUrlApi({ APP_ENV: 'toString' })).toThrow('APP_ENV inconnu');
  });

  it('place l’adresse dans extra.urlApi sans perdre app.json', () => {
    const sauvegarde = { ...process.env };
    delete process.env.APP_ENV;
    delete process.env.ALLONZY_API_URL;
    const config = configExpo({
      config: { name: 'Allonzy', slug: 'allonzy', android: { package: 'com.tmgz.allonzy' } },
      projectRoot: '.',
      staticConfigPath: null,
      packageJsonPath: null,
    });
    expect(config.android?.package).toBe('com.tmgz.allonzy');
    expect(config.extra?.urlApi).toBe(URLS_API.dev);
    process.env = sauvegarde;
  });
});

describe('Lecture de l’adresse dans l’app', () => {
  it('lit extra.urlApi de la configuration Expo', () => {
    expect(URL_API).toBe('http://api.test/api/v1');
    expect(lireUrlApi({ urlApi: 'https://x/api/v1' })).toBe('https://x/api/v1');
  });

  it('échoue clairement si l’adresse manque', () => {
    expect(() => lireUrlApi(undefined)).toThrow('extra.urlApi');
    expect(() => lireUrlApi({ urlApi: '' })).toThrow('extra.urlApi');
  });

  it('exige HTTPS hors développement', () => {
    expect(lireUrlApi({ urlApi: 'http://127.0.0.1:3000/api/v1' }, true)).toContain('http://');
    expect(() => lireUrlApi({ urlApi: 'http://127.0.0.1:3000/api/v1' }, false)).toThrow('HTTPS');
    expect(lireUrlApi({ urlApi: 'https://x/api/v1' }, false)).toBe('https://x/api/v1');
  });
});

describe('Identifiants des applications', () => {
  it('fixe le paquet Android et l’identifiant iOS', () => {
    const { expo } = require('../../app.json') as {
      expo: { ios: { bundleIdentifier: string }; android: { package: string } };
    };
    expect(expo.ios.bundleIdentifier).toBe('com.tmgz.allonzy');
    expect(expo.android.package).toBe('com.tmgz.allonzy');
  });
});

describe('Liens universels des invitations', () => {
  it('sans hôte, rien n’est ajouté (liens allonzy:// seulement)', () => {
    expect(liensUniversels(undefined)).toEqual({});
    expect(liensUniversels('')).toEqual({});
  });

  it('associe le domaine aux chemins /invitation sur iOS et Android', () => {
    const liens = liensUniversels('allonzy.exemple');
    expect(liens.ios?.associatedDomains).toEqual(['applinks:allonzy.exemple']);
    expect(liens.android?.intentFilters?.[0]).toMatchObject({
      autoVerify: true,
      data: [{ scheme: 'https', host: 'allonzy.exemple', pathPrefix: '/invitation/' }],
    });
  });

  it('refuse une adresse complète à la place du nom d’hôte', () => {
    expect(() => liensUniversels('https://allonzy.exemple')).toThrow('ALLONZY_LIENS_HOTE');
  });
});

describe('Fichier Firebase des notifications Android', () => {
  it('est repris de la variable EAS, et absent sans elle', () => {
    expect(fichierFirebase('/eas/google-services.json')).toEqual({
      android: { googleServicesFile: '/eas/google-services.json' },
    });
    expect(fichierFirebase(undefined)).toEqual({});
    expect(fichierFirebase('')).toEqual({});
  });
});

describe('Connexion Google', () => {
  const ios = '1-ios.apps.googleusercontent.com';
  const web = '1-web.apps.googleusercontent.com';

  it('ne garde que les identifiants clients fournis', () => {
    expect(identifiantsGoogle({})).toEqual({});
    expect(
      identifiantsGoogle({
        ALLONZY_GOOGLE_IOS_CLIENT_ID: ios,
        ALLONZY_GOOGLE_ANDROID_CLIENT_ID: '',
        ALLONZY_GOOGLE_WEB_CLIENT_ID: web,
      }),
    ).toEqual({ iosClientId: ios, webClientId: web });
  });

  it('déclare le schéma de retour iOS de Google à côté de celui de l’app', () => {
    expect(schemasApp('allonzy', undefined)).toEqual(['allonzy']);
    expect(schemasApp('allonzy', '1-ios.apps.googleusercontent.com')).toEqual([
      'allonzy',
      'com.googleusercontent.apps.1-ios',
    ]);
  });

  it('n’active Google que si la plateforme a son identifiant', () => {
    const extra = { google: { iosClientId: ios, webClientId: web, autre: 1 } };
    expect(lireConfigGoogle(extra, 'ios')).toEqual({ iosClientId: ios, webClientId: web });
    expect(lireConfigGoogle(extra, 'web')).not.toBeNull();
    expect(lireConfigGoogle(extra, 'android')).toBeNull();
    expect(lireConfigGoogle({ google: {} }, 'ios')).toBeNull();
    expect(lireConfigGoogle(undefined, 'ios')).toBeNull();
  });
});
