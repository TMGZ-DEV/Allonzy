// Signalement des plantages au format Sentry (« envelope »), compris par Sentry et GlitchTip.
// Sans SDK : rien n'est collecté automatiquement (ni utilisateur, ni requête, ni fil d'actions) ;
// seuls le type de l'erreur, son message nettoyé et sa pile partent, avec la version et l'environnement.
// Fiche : docs/decisions/2026-12-05-suivi-plantages.md.

/** Où envoyer : adresse de l'« envelope » et clé publique, tirées du DSN. */
export interface DestinationPlantages {
  url: string;
  cle: string;
  dsn: string;
}

/** Contexte fixe d'une source de plantages (l'API ou l'app). */
export interface ContextePlantages {
  /** Ex. `allonzy-api@0.0.0` ou `allonzy-mobile@0.1.0`. */
  version: string;
  /** Ex. `dev` ; jamais `local` ni `test` (le suivi y est coupé). */
  environnement: string;
  /** `node` pour l'API, `javascript` pour l'app. */
  plateforme: 'node' | 'javascript';
  /** Étiquettes sans donnée personnelle (ex. système du téléphone). */
  etiquettes?: Record<string, string>;
}

const MESSAGE_MAX = 500;
const LIGNES_PILE_MAX = 50;

/** DSN `https://<clé>@<hôte>[/<chemin>]/<projet>` ; null s'il est mal formé. */
export function analyserDsn(dsn: string): DestinationPlantages | null {
  let url: URL;
  try {
    url = new URL(dsn);
  } catch {
    return null;
  }
  const morceaux = url.pathname.split('/').filter(Boolean);
  const projet = morceaux.pop();
  if (url.protocol !== 'https:' || !url.username || url.password || !projet || !/^\d+$/.test(projet))
    return null;
  const chemin = morceaux.length > 0 ? `/${morceaux.join('/')}` : '';
  return { url: `${url.origin}${chemin}/api/${projet}/envelope/`, cle: url.username, dsn };
}

// Ordre important : les jetons (dont les JWT, qui contiennent des points) avant les e-mails.
const MOTIFS_SENSIBLES: [RegExp, string][] = [
  [/\bBearer\s+\S+/gi, 'Bearer [masqué]'],
  [/\beyJ[\w-]+\.[\w-]+\.[\w-]*/g, '[jeton]'],
  [/[^\s@<>"'(),;:]+@[^\s@<>"'(),;:]+\.[a-z]{2,}/gi, '[e-mail]'],
  [/((?:mot_?de_?passe|password|motDePasse|token|jeton|secret|code)\W{0,3})[^\s,;&"'}]+/gi, '$1[masqué]'],
  [/\b[\w-]{32,}\b/g, '[masqué]'],
  [/\bpostgres(?:ql)?:\/\/\S+/gi, '[url de base]'],
];

/** Retire du texte ce qui pourrait être une donnée personnelle ou un secret. */
export function nettoyerTexte(texte: string): string {
  let propre = texte;
  for (const [motif, remplacement] of MOTIFS_SENSIBLES) propre = propre.replace(motif, remplacement);
  return propre.length > MESSAGE_MAX ? `${propre.slice(0, MESSAGE_MAX)}…` : propre;
}

interface Cadre {
  function?: string;
  filename: string;
  lineno?: number;
  colno?: number;
}

/** Cadres d'une pile V8 ou Hermes (« at f (fichier:12:3) »), du plus ancien au plus récent. */
function cadresPile(pile: string | undefined): Cadre[] {
  if (!pile) return [];
  const cadres: Cadre[] = [];
  for (const ligne of pile.split('\n').slice(0, LIGNES_PILE_MAX)) {
    const trouve = /^\s*at (?:(.+?) \()?(?:address at )?(.+?):(\d+):(\d+)\)?$/.exec(ligne);
    if (!trouve) continue;
    const [, fonction, fichier = '', numLigne, colonne] = trouve;
    cadres.push({
      ...(fonction ? { function: fonction } : {}),
      filename: fichier,
      lineno: Number(numLigne),
      colno: Number(colonne),
    });
  }
  return cadres.reverse();
}

function identifiantEvenement(): string {
  let id = '';
  for (let i = 0; i < 32; i++) id += Math.floor(Math.random() * 16).toString(16);
  return id;
}

/** Événement Sentry minimal : jamais d'utilisateur, de requête ni de contexte de l'appareil. */
export function creerEvenementPlantage(
  erreur: unknown,
  contexte: ContextePlantages,
  etiquettes: Record<string, string> = {},
  maintenant: Date = new Date(),
): Record<string, unknown> {
  const estErreur = erreur instanceof Error;
  const type = estErreur ? erreur.name || 'Error' : 'ValeurLevee';
  // Une valeur levée qui n'est pas une Error peut être n'importe quoi (objet du client) : non envoyée.
  const message = estErreur ? nettoyerTexte(erreur.message) : `valeur de type ${typeof erreur}`;
  const cadres = estErreur ? cadresPile(erreur.stack) : [];
  return {
    event_id: identifiantEvenement(),
    timestamp: maintenant.toISOString(),
    platform: contexte.plateforme,
    level: 'error',
    release: contexte.version,
    environment: contexte.environnement,
    tags: { ...contexte.etiquettes, ...etiquettes },
    exception: {
      values: [
        {
          type: nettoyerTexte(type),
          value: message,
          ...(cadres.length > 0 ? { stacktrace: { frames: cadres } } : {}),
        },
      ],
    },
  };
}

type Fetch = (url: string, init: RequestInit) => Promise<{ ok: boolean; status: number }>;

/**
 * Envoie un événement ; ne lève jamais (un signalement raté ne doit pas aggraver un plantage).
 * Rend true si le service l'a accepté.
 */
export async function envoyerPlantage(
  destination: DestinationPlantages,
  evenement: Record<string, unknown>,
  { fetch: envoyer = fetch as Fetch, delaiMs = 3000 }: { fetch?: Fetch; delaiMs?: number } = {},
): Promise<boolean> {
  const corps = [
    JSON.stringify({
      event_id: evenement.event_id,
      dsn: destination.dsn,
      sent_at: new Date().toISOString(),
    }),
    JSON.stringify({ type: 'event' }),
    JSON.stringify(evenement),
  ].join('\n');
  // AbortController + setTimeout : AbortSignal.timeout manque dans Hermes.
  const controleur = new AbortController();
  const minuterie = setTimeout(() => controleur.abort(), delaiMs);
  try {
    const reponse = await envoyer(destination.url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-sentry-envelope',
        'X-Sentry-Auth': `Sentry sentry_version=7, sentry_key=${destination.cle}, sentry_client=allonzy/1.0`,
      },
      body: corps,
      signal: controleur.signal,
    });
    return reponse.ok;
  } catch {
    return false;
  } finally {
    clearTimeout(minuterie);
  }
}
