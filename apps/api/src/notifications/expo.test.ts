// Tests de l'envoyeur Expo Push, sans réseau : `fetch` est simulé.
import { describe, expect, it } from 'vitest';

import { EnvoyeurExpo, type MessagePush } from './expo';

function message(i: number): MessagePush {
  return {
    to: `ExponentPushToken[${String(i)}]`,
    title: 'G',
    body: 'Nouveau message',
    data: { type: 'message', groupeId: 'g' },
    sound: 'default',
  };
}

function fetchSimule(reponses: unknown[], statut = 200) {
  const appels: { url: string; corps: unknown }[] = [];
  const fn: typeof fetch = (url, init) => {
    const adresse = typeof url === 'string' ? url : url instanceof URL ? url.href : url.url;
    const corps = typeof init?.body === 'string' ? (JSON.parse(init.body) as unknown) : null;
    appels.push({ url: adresse, corps });
    return Promise.resolve(Response.json(reponses.shift(), { status: statut }));
  };
  return { appels, fn };
}

describe('EnvoyeurExpo', () => {
  it('envoie par lots de 100 et rend une issue par message, dans l’ordre', async () => {
    const messages = Array.from({ length: 101 }, (_, i) => message(i));
    const { appels, fn } = fetchSimule([
      {
        data: [
          { status: 'error', message: 'x', details: { error: 'DeviceNotRegistered' } },
          ...Array.from({ length: 99 }, (_, i) => ({ status: 'ok', id: `t${String(i)}` })),
        ],
      },
      { data: [{ status: 'ok', id: 'dernier' }] },
    ]);
    const issues = await new EnvoyeurExpo(fn).envoyer(messages);
    expect(appels.map((a) => a.url)).toEqual([
      'https://exp.host/--/api/v2/push/send',
      'https://exp.host/--/api/v2/push/send',
    ]);
    expect((appels[0]?.corps as unknown[]).length).toBe(100);
    expect(issues).toHaveLength(101);
    expect(issues[0]).toEqual({ statut: 'erreur', code: 'DeviceNotRegistered' });
    expect(issues[100]).toEqual({ statut: 'ok', id: 'dernier' });
  });

  it('lit les reçus', async () => {
    const { appels, fn } = fetchSimule([
      {
        data: {
          a: { status: 'ok' },
          b: { status: 'error', details: { error: 'DeviceNotRegistered' } },
        },
      },
    ]);
    const recus = await new EnvoyeurExpo(fn).lireRecus(['a', 'b']);
    expect(appels[0]).toEqual({
      url: 'https://exp.host/--/api/v2/push/getReceipts',
      corps: { ids: ['a', 'b'] },
    });
    expect(recus.get('b')).toEqual({ statut: 'erreur', code: 'DeviceNotRegistered' });
    expect(recus.get('a')).toEqual({ statut: 'ok', id: undefined });
  });

  it('échoue sur une erreur HTTP ou une réponse inattendue', async () => {
    await expect(new EnvoyeurExpo(fetchSimule([{}], 500).fn).envoyer([message(1)])).rejects.toThrow(
      '500',
    );
    await expect(
      new EnvoyeurExpo(fetchSimule([{ data: [] }]).fn).envoyer([message(1)]),
    ).rejects.toThrow();
    await expect(
      new EnvoyeurExpo(fetchSimule([{ rien: 1 }]).fn).lireRecus(['a']),
    ).rejects.toThrow();
  });
});
