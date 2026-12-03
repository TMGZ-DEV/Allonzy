import { z } from 'zod';

const schemaConfig = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']),
  HOST: z.string().min(1).default('127.0.0.1'),
  PORT: z.coerce.number().int().min(1).max(65535),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  DATABASE_URL: z.string().regex(/^postgres(ql)?:\/\//),
  // 32 octets aléatoires au moins (43 caractères en base64) : `openssl rand -base64 32`.
  // La valeur d'exemple de .env.example est refusée pour ne jamais démarrer avec un secret public.
  JWT_SECRET: z
    .string()
    .min(43)
    .refine((s) => !s.includes('remplacer')),
  // Nombre de proxys inverses devant l'API (0 : aucun). Sert à lire la vraie IP pour les limites de débit ;
  // une valeur trop grande rendrait X-Forwarded-For falsifiable.
  TRUST_PROXY: z.coerce.number().int().min(0).max(5).default(0),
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
