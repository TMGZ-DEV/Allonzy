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
    });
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
