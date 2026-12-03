import { z } from 'zod';

const schemaConfig = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']),
  HOST: z.string().min(1).default('127.0.0.1'),
  PORT: z.coerce.number().int().min(1).max(65535),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  DATABASE_URL: z.string().regex(/^postgres(ql)?:\/\//),
  // 32 octets aléatoires au moins (43 caractères en base64) : `openssl rand -base64 32`.
  JWT_SECRET: z.string().min(43),
});

export type Config = z.infer<typeof schemaConfig>;

export class ErreurConfiguration extends Error {}

/**
 * Valide les variables d'environnement. Le message n'énumère que les noms des
 * variables fautives, jamais leurs valeurs (elles pourront contenir des secrets).
 */
export function chargerConfig(env: NodeJS.ProcessEnv): Config {
  const resultat = schemaConfig.safeParse(env);
  if (resultat.success) return resultat.data;

  const problemes = resultat.error.issues.map((p) => {
    const nom = p.path.join('.');
    return env[nom] === undefined ? `${nom} (manquante)` : `${nom} (invalide)`;
  });
  throw new ErreurConfiguration(
    `Configuration invalide, variables à corriger : ${[...new Set(problemes)].join(', ')}. Voir apps/api/.env.example.`,
  );
}
