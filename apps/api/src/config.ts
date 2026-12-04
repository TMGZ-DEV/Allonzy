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
  // Stockage des photos (S3 sur Garage, adressage path-style) : toutes les variables ou aucune.
  S3_ENDPOINT: z.url({ protocol: /^https?$/ }).optional(),
  // Adresse joignable par les téléphones, utilisée dans les URL présignées (défaut : S3_ENDPOINT).
  S3_URL_PUBLIQUE: z.url({ protocol: /^https?$/ }).optional(),
  S3_REGION: z.string().min(1).default('garage'),
  S3_BUCKET: z.string().min(3).optional(),
  S3_ACCESS_KEY_ID: z.string().min(1).optional(),
  S3_SECRET_ACCESS_KEY: z.string().min(1).optional(),
  // Adresse web des liens d'invitation (`<URL_LIENS>/invitation/<code>`), servie par cette API.
  // Absente : liens directs vers l'app (allonzy://), sans page de repli.
  // Origine seule : les fichiers d'association (/.well-known) ne valent qu'à la racine du domaine.
  URL_LIENS: z
    .url({ protocol: /^https?$/ })
    .refine((url) => new URL(url).origin === url.replace(/\/+$/, ''), 'origine seule, sans chemin')
    .optional(),
  // Liens universels iOS : Team ID du compte Apple Developer (10 caractères).
  APPLE_TEAM_ID: z
    .string()
    .regex(/^[A-Z0-9]{10}$/)
    .optional(),
  // App Links Android : empreintes SHA-256 des certificats de signature, séparées par des virgules.
  ANDROID_EMPREINTES_SHA256: z
    .string()
    .optional()
    .transform((s) =>
      (s ?? '')
        .split(',')
        .map((e) => e.trim())
        .filter(Boolean),
    )
    .pipe(z.array(z.string().regex(/^([0-9A-F]{2}:){31}[0-9A-F]{2}$/))),
  // Connexion Google : identifiants clients OAuth (iOS, Android, web) admis comme audience du jeton,
  // séparés par des virgules. Publics mais propres à chaque environnement ; vide : connexion Google refusée (503).
  GOOGLE_CLIENT_IDS: z
    .string()
    .optional()
    .transform((s) =>
      (s ?? '')
        .split(',')
        .map((e) => e.trim())
        .filter(Boolean),
    )
    .pipe(z.array(z.string().regex(/^[\w.-]+\.apps\.googleusercontent\.com$/))),
});

const VARIABLES_S3 = [
  'S3_ENDPOINT',
  'S3_BUCKET',
  'S3_ACCESS_KEY_ID',
  'S3_SECRET_ACCESS_KEY',
] as const;

const schemaConfigComplete = schemaConfig.superRefine((config, ctx) => {
  // En production, un lien d'invitation en clair exposerait son code.
  if (config.NODE_ENV === 'production' && config.URL_LIENS?.startsWith('http:')) {
    ctx.addIssue({ code: 'custom', path: ['URL_LIENS'], message: 'https exigé en production' });
  }
  const presentes = VARIABLES_S3.filter((nom) => config[nom] !== undefined);
  if (presentes.length === 0 || presentes.length === VARIABLES_S3.length) return;
  for (const nom of VARIABLES_S3) {
    if (config[nom] === undefined)
      ctx.addIssue({ code: 'custom', path: [nom], message: 'manquante' });
  }
});

export type Config = z.infer<typeof schemaConfig>;

export class ErreurConfiguration extends Error {}

/**
 * Valide les variables d'environnement. Le message n'énumère que les noms des
 * variables fautives, jamais leurs valeurs (elles pourront contenir des secrets).
 */
export function chargerConfig(env: NodeJS.ProcessEnv): Config {
  const resultat = schemaConfigComplete.safeParse(env);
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
