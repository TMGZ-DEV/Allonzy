import { describe, expect, it } from 'vitest';

import { ajouterMessage, type Message, MESSAGE_MAX, schemaEnvoiMessage } from './messages';

const message = (id: string, creeLe: string): Message => ({
  id,
  groupeId: '00000000-0000-4000-8000-000000000000',
  contenu: 'Salut',
  creeLe,
  auteur: { utilisateurId: '00000000-0000-4000-8000-000000000001', pseudo: 'lea' },
});

describe('schemaEnvoiMessage', () => {
  it('accepte un message et retire les espaces autour', () => {
    expect(schemaEnvoiMessage.parse({ contenu: '  On part à 8 h  ' })).toEqual({
      contenu: 'On part à 8 h',
    });
  });

  it('refuse un message vide ou fait d’espaces', () => {
    expect(schemaEnvoiMessage.safeParse({ contenu: '' }).success).toBe(false);
    expect(schemaEnvoiMessage.safeParse({ contenu: ' \n\t ' }).success).toBe(false);
    expect(schemaEnvoiMessage.safeParse({}).success).toBe(false);
  });

  it('accepte 2 000 caractères et refuse au-delà', () => {
    expect(schemaEnvoiMessage.safeParse({ contenu: 'a'.repeat(MESSAGE_MAX) }).success).toBe(true);
    expect(schemaEnvoiMessage.safeParse({ contenu: 'a'.repeat(MESSAGE_MAX + 1) }).success).toBe(
      false,
    );
  });

  it('refuse un champ inconnu (auteur imposé par le client)', () => {
    expect(schemaEnvoiMessage.safeParse({ contenu: 'Salut', auteurId: 'x' }).success).toBe(false);
  });

  it('refuse le caractère nul, que PostgreSQL ne stocke pas', () => {
    expect(schemaEnvoiMessage.safeParse({ contenu: 'Sa\u0000lut' }).success).toBe(false);
  });

  it('accepte un identifiant UUID choisi par le client, et rien d’autre', () => {
    const id = '0b8f5a0e-7c1d-4b3a-9e2f-1a2b3c4d5e6f';
    expect(schemaEnvoiMessage.parse({ id, contenu: 'Salut' })).toEqual({ id, contenu: 'Salut' });
    expect(schemaEnvoiMessage.safeParse({ id: 'abc', contenu: 'Salut' }).success).toBe(false);
  });
});

describe('ajouterMessage', () => {
  const a = message('00000000-0000-4000-8000-00000000000a', '2026-12-19T10:00:00.000Z');
  const b = message('00000000-0000-4000-8000-00000000000b', '2026-12-19T10:01:00.000Z');

  it('range le message à sa place chronologique', () => {
    expect(ajouterMessage([b], a).map((m) => m.id)).toEqual([a.id, b.id]);
    expect(ajouterMessage([a], b).map((m) => m.id)).toEqual([a.id, b.id]);
  });

  it('ne double pas un message déjà présent', () => {
    expect(ajouterMessage([a, b], a)).toHaveLength(2);
  });
});
