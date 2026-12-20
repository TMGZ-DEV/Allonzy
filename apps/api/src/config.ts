import { analyserDsn, schemaVersionApp } from '@allonzy/shared';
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
  // Version minimale de l'app (mise à jour obligatoire, T16.3) : absente, toutes les versions passent.
  APP_VERSION_MINIMALE: schemaVersionApp.optional(),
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
  // Connexion Apple : identifiants d'application (bundle iOS, ex. com.tmgz.allonzy) admis comme
  // audience du jeton, séparés par des virgules ; vide : connexion Apple refusée (503).
  APPLE_CLIENT_IDS: z
    .string()
    .optional()
    .transform((s) =>
      (s ?? '')
        .split(',')
        .map((e) => e.trim())
        .filter(Boolean),
    )
    .pipe(z.array(z.string().regex(/^[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+$/))),
  // Clé « Sign in with Apple » (compte Apple Developer), pour révoquer l'accès à la suppression
  // du compte : identifiant de la clé et contenu du .p8 (« \n » admis, secret), avec APPLE_TEAM_ID.
  APPLE_CLE_ID: z
    .string()
    .regex(/^[A-Z0-9]{10}$/)
    .optional(),
  APPLE_CLE_PRIVEE: z
    .string()
    .transform((s) => s.replace(/\\n/g, '\n'))
    .pipe(z.string().includes('-----BEGIN PRIVATE KEY-----'))
    .optional(),
  // Envoi des e-mails (docs/infra/envoi-emails.md) : `capture` (défaut) les garde sans rien envoyer ;
  // `resend` les envoie par l'API de Resend, jamais dans les tests.
  EMAIL_TRANSPORT: z.enum(['capture', 'resend']).default('capture'),
  // Adresse d'expédition, ex. « Allonzy <bonjour@allonzy.app> » (domaine vérifié chez Resend).
  EMAIL_EXPEDITEUR: z
    .string()
    .regex(/^(?:[^<>\r\n]+ <[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+>|[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+)$/)
    .optional(),
  // Clé d'API Resend, droit d'envoi seul (secret, serveur/.env).
  RESEND_API_KEY: z
    .string()
    .regex(/^re_\w{10,}$/)
    .optional(),
  // Mode capture : dossier où écrire chaque e-mail en texte (optionnel ; absent : mémoire seule).
  EMAIL_DOSSIER_CAPTURE: z.string().min(1).optional(),
  // Suivi des plantages (docs/infra/suivi-plantages.md) : DSN du projet API chez Sentry ou GlitchTip.
  // Absent : suivi coupé. Interdit hors NODE_ENV=production (local et tests).
  PLANTAGES_DSN: z
    .string()
    .refine((dsn) => analyserDsn(dsn) !== null, 'DSN https://<clé>@<hôte>/<projet> attendu')
    .optional(),
  // Environnement affiché dans le suivi (ex. dev) ; obligatoire avec le DSN.
  PLANTAGES_ENVIRONNEMENT: z
    .string()
    .regex(/^[a-z][a-z0-9-]{0,31}$/)
    .refine((nom) => !['local', 'test'].includes(nom), 'suivi coupé en local et en test')
    .optional(),
  // Version affichée (optionnelle ; défaut : version de apps/api/package.json).
  PLANTAGES_VERSION: z
    .string()
    .regex(/^[\w.+-]{1,64}$/)
    .optional(),
});

const VARIABLES_S3 = [
  'S3_ENDPOINT',
  'S3_BUCKET',
  'S3_ACCESS_KEY_ID',
  'S3_SECRET_ACCESS_KEY',
] as const;

/** Clé Apple : APPLE_TEAM_ID sert aussi seul (liens d'invitation), pas les deux autres. */
const VARIABLES_CLE_APPLE = ['APPLE_TEAM_ID', 'APPLE_CLE_ID', 'APPLE_CLE_PRIVEE'] as const;

/**
 * Toutes ou aucune de `noms` dès qu'une de `declencheurs` est présente : une configuration
 * à moitié remplie est une erreur, pas un service coupé.
 */
function exigerToutesOuAucune(
  config: Record<string, unknown>,
  noms: readonly string[],
  ctx: z.RefinementCtx,
  declencheurs: readonly string[] = noms,
): void {
  const presentes = noms.filter((nom) => config[nom] !== undefined);
  if (presentes.length === noms.length) return;
  if (!declencheurs.some((nom) => config[nom] !== undefined)) return;
  for (const nom of noms) {
    if (config[nom] === undefined)
      ctx.addIssue({ code: 'custom', path: [nom], message: 'manquante' });
  }
}

const schemaConfigComplete = schemaConfig.superRefine((config, ctx) => {
  // En production, un lien d'invitation en clair exposerait son code.
  if (config.NODE_ENV === 'production' && config.URL_LIENS?.startsWith('http:')) {
    ctx.addIssue({ code: 'custom', path: ['URL_LIENS'], message: 'https exigé en production' });
  }
  // Expo Go (bundle d'Expo) ne sert qu'aux essais : en production, seul notre bundle est admis.
  if (config.NODE_ENV === 'production' && config.APPLE_CLIENT_IDS.includes('host.exp.Exponent')) {
    ctx.addIssue({ code: 'custom', path: ['APPLE_CLIENT_IDS'], message: 'Expo Go interdit' });
  }
  // Les tests ne doivent jamais envoyer un vrai e-mail.
  if (config.NODE_ENV === 'test' && config.EMAIL_TRANSPORT === 'resend') {
    ctx.addIssue({ code: 'custom', path: ['EMAIL_TRANSPORT'], message: 'capture exigée en test' });
  }
  // Les fichiers de capture contiennent des liens à usage unique : jamais sur un serveur.
  if (config.NODE_ENV === 'production' && config.EMAIL_DOSSIER_CAPTURE !== undefined) {
    ctx.addIssue({
      code: 'custom',
      path: ['EMAIL_DOSSIER_CAPTURE'],
      message: 'interdit en production',
    });
  }
  if (config.EMAIL_TRANSPORT === 'resend') {
    for (const nom of ['EMAIL_EXPEDITEUR', 'RESEND_API_KEY'] as const) {
      if (config[nom] === undefined)
        ctx.addIssue({ code: 'custom', path: [nom], message: 'manquante' });
    }
  }
  // Le suivi des plantages ne tourne que sur un serveur (le serveur de développement est en production).
  if (config.NODE_ENV !== 'production' && config.PLANTAGES_DSN !== undefined) {
    ctx.addIssue({ code: 'custom', path: ['PLANTAGES_DSN'], message: 'réservé à la production' });
  }
  if (config.PLANTAGES_DSN !== undefined && config.PLANTAGES_ENVIRONNEMENT === undefined) {
    ctx.addIssue({ code: 'custom', path: ['PLANTAGES_ENVIRONNEMENT'], message: 'manquante' });
  }
  exigerToutesOuAucune(config, VARIABLES_S3, ctx);
  exigerToutesOuAucune(config, VARIABLES_CLE_APPLE, ctx, ['APPLE_CLE_ID', 'APPLE_CLE_PRIVEE']);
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
