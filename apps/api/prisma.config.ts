import { existsSync } from 'node:fs';
import { defineConfig } from 'prisma/config';

// Le CLI Prisma lit DATABASE_URL dans apps/api/.env (non versionné) s'il existe.
if (existsSync('.env')) process.loadEnvFile('.env');

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    path: 'prisma/migrations',
    seed: 'tsx prisma/seed.ts',
  },
  datasource: {
    // Valeur factice si absente : `prisma generate` n'a pas besoin de base.
    url: process.env.DATABASE_URL ?? 'postgresql://absent@127.0.0.1:5432/absent',
  },
});
