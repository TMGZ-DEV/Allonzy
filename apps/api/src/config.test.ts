import { spawnSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';

import { chargerConfig, ErreurConfiguration } from './config';

describe('chargerConfig', () => {
  it('accepte une configuration valide et applique les défauts', () => {
    expect(chargerConfig({ NODE_ENV: 'test', PORT: '3000' })).toEqual({
      NODE_ENV: 'test',
      HOST: '127.0.0.1',
      PORT: 3000,
      LOG_LEVEL: 'info',
    });
  });

  it('accepte un HOST explicite', () => {
    expect(chargerConfig({ NODE_ENV: 'test', PORT: '3000', HOST: '0.0.0.0' }).HOST).toBe('0.0.0.0');
  });

  it('nomme les variables manquantes ou invalides sans citer leurs valeurs', () => {
    const appel = () => chargerConfig({ PORT: 'valeur-secrete' });
    expect(appel).toThrow(ErreurConfiguration);
    expect(appel).toThrow(/NODE_ENV \(manquante\).*PORT \(invalide\)/);
    expect(appel).not.toThrow(/valeur-secrete/);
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
