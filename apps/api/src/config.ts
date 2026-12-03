import { z } from 'zod';

/** Origine exacte (schéma http(s), hôte, port éventuel), sans chemin ni joker « * ». */
function estOrigine(valeur: string): boolean {
  try {
    const url = new URL(valeur);
    return /^https?:$/.test(url.protocol) && url.origin === valeur && !valeur.includes('*');
  } catch {
    return false;
  }
}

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
  // Origines web admises (CORS), séparées par des virgules ; vide : aucune. L'app native n'en a pas besoin.
  CORS_ORIGINES: z
    .string()
    .default('')
    .transform((s) =>
      s
        .split(',')
        .map((o) => o.trim())
        .filter(Boolean),
    )
    .pipe(z.array(z.string().refine(estOrigine, 'origine invalide'))),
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
    // Nom de la variable seul (une liste signale aussi l'indice fautif).
    const nom = String(p.path[0]);
    return env[nom] === undefined ? `${nom} (manquante)` : `${nom} (invalide)`;
  });
  throw new ErreurConfiguration(
    `Configuration invalide, variables à corriger : ${[...new Set(problemes)].join(', ')}. Voir apps/api/.env.example.`,
  );
}
