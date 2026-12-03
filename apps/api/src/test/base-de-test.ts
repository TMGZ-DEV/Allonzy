// Base PostgreSQL séparée des tests (allonzy_test), partagée par les tests qui touchent la base.
// URL lue dans TEST_DATABASE_URL (environnement ou apps/api/.env) ; sans elle, ces tests sont sautés.
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseEnv } from 'node:util';

import { creerClientPrisma, type PrismaClient } from '../base';

export function urlDeTest(): string | undefined {
  if (process.env.TEST_DATABASE_URL) return process.env.TEST_DATABASE_URL;
  const fichier = join(import.meta.dirname, '..', '..', '.env');
  if (existsSync(fichier)) return parseEnv(readFileSync(fichier, 'utf8')).TEST_DATABASE_URL;
  return undefined;
}

/** Applique les migrations puis ouvre un client ; refuse toute base dont le nom ne finit pas par _test. */
export function preparerBaseDeTest(url: string | undefined): PrismaClient {
  if (!url || !new URL(url).pathname.endsWith('_test')) {
    throw new Error('TEST_DATABASE_URL doit viser une base dont le nom finit par _test.');
  }
  const res = spawnSync('npx', ['prisma', 'migrate', 'deploy'], {
    cwd: join(import.meta.dirname, '..', '..'),
    env: { ...process.env, DATABASE_URL: url },
    encoding: 'utf8',
  });
  if (res.status !== 0) throw new Error(`migrate deploy a échoué :\n${res.stderr}`);
  return creerClientPrisma(url);
}
