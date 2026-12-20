// Envoi des notifications par le service Expo Push (T11.0), sans compte ni SDK :
// https://docs.expo.dev/push-notifications/sending-notifications/
import { z } from 'zod';

/** Message tel qu'Expo l'attend ; `data` ne porte que des identifiants, jamais de contenu. */
export interface MessagePush {
  to: string;
  title: string;
  body: string;
  data: Record<string, string>;
  sound: 'default';
}

/** Réponse d'Expo pour un message (ticket) ou, plus tard, pour sa livraison (reçu). */
export type IssuePush = { statut: 'ok'; id?: string } | { statut: 'erreur'; code?: string };

/** Erreur d'Expo qui signifie que le jeton ne sert plus (application désinstallée, jeton révoqué). */
export const JETON_INVALIDE = 'DeviceNotRegistered';

/** Ce dont le service de notifications a besoin : remplacé par un envoyeur simulé dans les tests. */
export interface EnvoyeurPush {
  /** Envoie les messages ; rend une issue par message, dans le même ordre. */
  envoyer(messages: readonly MessagePush[]): Promise<IssuePush[]>;
  /** Lit les reçus de livraison des tickets donnés (ceux qui ne sont pas encore prêts manquent). */
  lireRecus(ids: readonly string[]): Promise<Map<string, IssuePush>>;
}

/** Messages par requête et identifiants de reçus par requête admis par Expo. */
const LOT_ENVOI = 100;
const LOT_RECUS = 300;
const DELAI_REQUETE_MS = 10_000;

const schemaIssue = z.union([
  z.object({ status: z.literal('ok'), id: z.string().optional() }),
  z.object({
    status: z.literal('error'),
    details: z.object({ error: z.string().optional() }).optional(),
  }),
]);
const schemaTickets = z.object({ data: z.array(schemaIssue) });
const schemaRecus = z.object({ data: z.record(z.string(), schemaIssue) });

function versIssue(issue: z.infer<typeof schemaIssue>): IssuePush {
  return issue.status === 'ok'
    ? { statut: 'ok', id: issue.id }
    : { statut: 'erreur', code: issue.details?.error };
}

function lots<T>(elements: readonly T[], taille: number): T[][] {
  const resultat: T[][] = [];
  for (let i = 0; i < elements.length; i += taille) resultat.push(elements.slice(i, i + taille));
  return resultat;
}

type Fetch = typeof fetch;

export class EnvoyeurExpo implements EnvoyeurPush {
  constructor(
    private readonly fetchFn: Fetch = (...args) => fetch(...args),
    private readonly urlBase = 'https://exp.host/--/api/v2/push',
  ) {}

  private async poster(chemin: string, corps: unknown): Promise<unknown> {
    const reponse = await this.fetchFn(`${this.urlBase}${chemin}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(corps),
      signal: AbortSignal.timeout(DELAI_REQUETE_MS),
    });
    if (!reponse.ok) throw new Error(`Expo Push a répondu ${String(reponse.status)}`);
    return reponse.json();
  }

  async envoyer(messages: readonly MessagePush[]): Promise<IssuePush[]> {
    const issues: IssuePush[] = [];
    for (const lot of lots(messages, LOT_ENVOI)) {
      const { data } = schemaTickets.parse(await this.poster('/send', lot));
      if (data.length !== lot.length) throw new Error('Expo Push : nombre de tickets inattendu');
      issues.push(...data.map(versIssue));
    }
    return issues;
  }

  async lireRecus(ids: readonly string[]): Promise<Map<string, IssuePush>> {
    const recus = new Map<string, IssuePush>();
    for (const lot of lots(ids, LOT_RECUS)) {
      const { data } = schemaRecus.parse(await this.poster('/getReceipts', { ids: lot }));
      for (const [id, issue] of Object.entries(data)) recus.set(id, versIssue(issue));
    }
    return recus;
  }
}
