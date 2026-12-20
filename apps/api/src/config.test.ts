import { spawnSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';

import { chargerConfig, ErreurConfiguration } from './config';

const BASE = {
  NODE_ENV: 'test',
  PORT: '3000',
  DATABASE_URL: 'postgresql://u:p@127.0.0.1:5432/allonzy_test',
  JWT_SECRET: 'x'.repeat(43),
};

describe('chargerConfig', () => {
  it('accepte une configuration valide et applique les défauts', () => {
    expect(chargerConfig(BASE)).toEqual({
      ...BASE,
      HOST: '127.0.0.1',
      PORT: 3000,
      LOG_LEVEL: 'info',
      TRUST_PROXY: 0,
      CORS_ORIGINES: [],
      S3_REGION: 'garage',
      ANDROID_EMPREINTES_SHA256: [],
      GOOGLE_CLIENT_IDS: [],
      APPLE_CLIENT_IDS: [],
      EMAIL_TRANSPORT: 'capture',
    });
  });

  it('lit la connexion Apple : bundles, clé de révocation complète ou absente', () => {
    expect(
      chargerConfig({ ...BASE, APPLE_CLIENT_IDS: 'com.tmgz.allonzy, host.exp.Exponent' })
        .APPLE_CLIENT_IDS,
    ).toEqual(['com.tmgz.allonzy', 'host.exp.Exponent']);
    expect(() => chargerConfig({ ...BASE, APPLE_CLIENT_IDS: 'pas un bundle' })).toThrow(
      'APPLE_CLIENT_IDS',
    );
    expect(() =>
      chargerConfig({ ...BASE, NODE_ENV: 'production', APPLE_CLIENT_IDS: 'host.exp.Exponent' }),
    ).toThrow('APPLE_CLIENT_IDS');
    const cle = {
      APPLE_TEAM_ID: 'ABCDE12345',
      APPLE_CLE_ID: 'FGHIJ67890',
      APPLE_CLE_PRIVEE: String.raw`-----BEGIN PRIVATE KEY-----\nabc\n-----END PRIVATE KEY-----`,
    };
    expect(chargerConfig({ ...BASE, ...cle }).APPLE_CLE_PRIVEE).toBe(
      '-----BEGIN PRIVATE KEY-----\nabc\n-----END PRIVATE KEY-----',
    );
    // Équipe seule : admise (liens d'invitation) ; clé incomplète : erreur sans la valeur.
    expect(() => chargerConfig({ ...BASE, APPLE_TEAM_ID: 'ABCDE12345' })).not.toThrow();
    expect(() => chargerConfig({ ...BASE, APPLE_CLE_PRIVEE: cle.APPLE_CLE_PRIVEE })).toThrow(
      'APPLE_TEAM_ID (manquante), APPLE_CLE_ID (manquante).',
    );
    expect(() => chargerConfig({ ...BASE, ...cle, APPLE_CLE_PRIVEE: 'pas une clé' })).toThrow(
      'APPLE_CLE_PRIVEE',
    );
  });

  it('lit les identifiants clients Google et refuse ceux qui ne sont pas de Google', () => {
    const ios = '123-ios.apps.googleusercontent.com';
    const web = '123-web.apps.googleusercontent.com';
    expect(
      chargerConfig({ ...BASE, GOOGLE_CLIENT_IDS: ` ${ios} ,${web}` }).GOOGLE_CLIENT_IDS,
    ).toEqual([ios, web]);
    expect(() => chargerConfig({ ...BASE, GOOGLE_CLIENT_IDS: 'pirate.exemple' })).toThrow(
      'GOOGLE_CLIENT_IDS',
    );
  });

  it('lit la configuration des liens d’invitation et refuse les valeurs mal formées', () => {
    const empreinte = Array.from({ length: 32 }, () => 'AB').join(':');
    expect(
      chargerConfig({
        ...BASE,
        URL_LIENS: 'https://allonzy.exemple',
        APPLE_TEAM_ID: 'ABCDE12345',
        ANDROID_EMPREINTES_SHA256: ` ${empreinte} ,${empreinte}`,
      }),
    ).toMatchObject({
      URL_LIENS: 'https://allonzy.exemple',
      APPLE_TEAM_ID: 'ABCDE12345',
      ANDROID_EMPREINTES_SHA256: [empreinte, empreinte],
    });
    expect(() => chargerConfig({ ...BASE, URL_LIENS: 'ftp://a.test' })).toThrow('URL_LIENS');
    expect(() => chargerConfig({ ...BASE, URL_LIENS: 'https://a.test/x' })).toThrow('URL_LIENS');
    expect(chargerConfig({ ...BASE, URL_LIENS: 'http://a.test' }).URL_LIENS).toBe('http://a.test');
    expect(() =>
      chargerConfig({ ...BASE, NODE_ENV: 'production', URL_LIENS: 'http://a.test' }),
    ).toThrow('URL_LIENS');
    expect(() => chargerConfig({ ...BASE, APPLE_TEAM_ID: 'abc' })).toThrow('APPLE_TEAM_ID');
    expect(() => chargerConfig({ ...BASE, ANDROID_EMPREINTES_SHA256: 'AB:CD' })).toThrow(
      'ANDROID_EMPREINTES_SHA256',
    );
  });

  it('valide la version minimale de l’app', () => {
    expect(chargerConfig(BASE).APP_VERSION_MINIMALE).toBeUndefined();
    expect(chargerConfig({ ...BASE, APP_VERSION_MINIMALE: '0.2.0' }).APP_VERSION_MINIMALE).toBe(
      '0.2.0',
    );
    expect(() => chargerConfig({ ...BASE, APP_VERSION_MINIMALE: 'v1' })).toThrow(
      'APP_VERSION_MINIMALE',
    );
  });

  it('lit la liste des origines CORS et refuse un joker ou un chemin', () => {
    expect(
      chargerConfig({
        ...BASE,
        CORS_ORIGINES: ' https://a.test , http://localhost:8081,http://[::1]:8081',
      }).CORS_ORIGINES,
    ).toEqual(['https://a.test', 'http://localhost:8081', 'http://[::1]:8081']);
    for (const mauvaise of [
      '*',
      'https://a.test/',
      'a.test',
      'https://*.a.test',
      'ftp://a.test',
      'HTTPS://A.TEST',
    ]) {
      expect(() => chargerConfig({ ...BASE, CORS_ORIGINES: mauvaise })).toThrow(
        'CORS_ORIGINES (invalide)',
      );
    }
  });

  it('accepte un HOST explicite', () => {
    expect(chargerConfig({ ...BASE, HOST: '0.0.0.0' }).HOST).toBe('0.0.0.0');
  });

  it('nomme les variables manquantes ou invalides sans citer leurs valeurs', () => {
    const appel = () => chargerConfig({ PORT: 'valeur-secrete' });
    expect(appel).toThrow(ErreurConfiguration);
    expect(appel).toThrow(/NODE_ENV \(manquante\).*PORT \(invalide\)/);
    expect(appel).not.toThrow(/valeur-secrete/);
  });

  it('refuse la valeur d’exemple du secret JWT, même assez longue', () => {
    const exemple = 'a-remplacer-par-openssl-rand-base64-32-xxxxxx';
    expect(() => chargerConfig({ ...BASE, JWT_SECRET: exemple })).toThrow(
      /JWT_SECRET \(invalide\)/,
    );
  });

  it('lit le nombre de proxys de confiance et refuse une valeur négative', () => {
    expect(chargerConfig({ ...BASE, TRUST_PROXY: '1' }).TRUST_PROXY).toBe(1);
    expect(() => chargerConfig({ ...BASE, TRUST_PROXY: '-1' })).toThrow(/TRUST_PROXY \(invalide\)/);
  });

  it('refuse un secret JWT trop court', () => {
    expect(() => chargerConfig({ ...BASE, JWT_SECRET: 'court' })).toThrow(
      /JWT_SECRET \(invalide\)/,
    );
  });
});

describe("démarrage de l'API", () => {
  it('refuse de démarrer sans configuration : code de sortie non nul et message clair', () => {
    const res = spawnSync(process.execPath, ['--import', 'tsx', 'src/index.ts'], {
      cwd: import.meta.dirname + '/..',
      env: { PATH: process.env.PATH ?? '' },
      encoding: 'utf8',
    });
    expect(res.status).toBe(1);
    expect(res.stderr).toContain('NODE_ENV (manquante)');
  }, 20_000);
});
