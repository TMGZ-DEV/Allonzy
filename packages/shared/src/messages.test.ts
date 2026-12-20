import { describe, expect, it } from 'vitest';

import {
  ajouterMessage,
  type Message,
  type Sondage,
  MESSAGE_MAX,
  OPTION_SONDAGE_MAX,
  remplacerMessage,
  retirerMessage,
  schemaEnvoiMessage,
  schemaMessage,
  schemaMessageSupprime,
  schemaVoteSondage,
  voteDe,
} from './messages';

const a0 = '00000000-0000-4000-8000-000000000000';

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

describe('photo dans un message (T03.5)', () => {
  const photoId = '0b8f5a0e-7c1d-4b3a-9e2f-1a2b3c4d5e6f';

  it('accepte une photo sans texte, ou avec une légende', () => {
    expect(schemaEnvoiMessage.parse({ photoId })).toEqual({ contenu: '', photoId });
    expect(schemaEnvoiMessage.parse({ photoId, contenu: '  Vue !  ' })).toEqual({
      contenu: 'Vue !',
      photoId,
    });
  });

  it('refuse un identifiant de photo invalide et une photo sur un sondage', () => {
    expect(schemaEnvoiMessage.safeParse({ photoId: 'abc' }).success).toBe(false);
    expect(
      schemaEnvoiMessage.safeParse({ photoId, contenu: 'Resto ?', options: ['A', 'B'] }).success,
    ).toBe(false);
  });

  it('relit un message photo sans texte', () => {
    const lu = schemaMessage.safeParse({
      ...message('00000000-0000-4000-8000-00000000000a', '2026-12-19T10:00:00.000Z'),
      contenu: '',
      photo: {
        id: photoId,
        url: 'https://photos.exemple/p.jpg',
        expireLe: '2026-12-19T10:05:00.000Z',
        miniature: {
          url: 'https://photos.exemple/p.min.jpg',
          expireLe: '2026-12-19T10:05:00.000Z',
        },
      },
    });
    expect(lu.success).toBe(true);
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

describe('sondage (T03.4)', () => {
  const sondage = (options: unknown) =>
    schemaEnvoiMessage.safeParse({ contenu: 'Resto ?', options });

  it('accepte une question et 2 à 6 options, espaces retirés', () => {
    expect(schemaEnvoiMessage.parse({ contenu: 'Resto ?', options: [' Pizza ', 'Sushi'] })).toEqual(
      {
        contenu: 'Resto ?',
        options: ['Pizza', 'Sushi'],
      },
    );
    expect(sondage(['a', 'b', 'c', 'd', 'e', 'f']).success).toBe(true);
  });

  it('refuse moins de 2 ou plus de 6 options', () => {
    expect(sondage(['Pizza']).success).toBe(false);
    expect(sondage([]).success).toBe(false);
    expect(sondage(['a', 'b', 'c', 'd', 'e', 'f', 'g']).success).toBe(false);
  });

  it('refuse une option vide, trop longue, en double ou avec un caractère nul', () => {
    expect(sondage(['Pizza', '  ']).success).toBe(false);
    expect(sondage(['Pizza', 'a'.repeat(OPTION_SONDAGE_MAX + 1)]).success).toBe(false);
    expect(sondage(['Pizza', 'pizza ']).success).toBe(false);
    expect(sondage(['Pizza', 'Su\u0000shi']).success).toBe(false);
  });

  it('le vote ne porte qu’une option, et rien d’autre', () => {
    const optionId = '00000000-0000-4000-8000-0000000000c1';
    expect(schemaVoteSondage.parse({ optionId })).toEqual({ optionId });
    expect(schemaVoteSondage.safeParse({ optionId: 'x' }).success).toBe(false);
    expect(schemaVoteSondage.safeParse({ optionId, utilisateurId: optionId }).success).toBe(false);
  });

  const moi = '00000000-0000-4000-8000-000000000001';
  const resultats: Sondage = {
    options: [
      { id: '00000000-0000-4000-8000-0000000000c1', libelle: 'Pizza', votants: [] },
      { id: '00000000-0000-4000-8000-0000000000c2', libelle: 'Sushi', votants: [moi] },
    ],
  };
  const avecSondage: Message = {
    ...message('00000000-0000-4000-8000-00000000000a', '2026-12-19T10:00:00.000Z'),
    sondage: resultats,
  };

  it('voteDe rend l’option choisie, ou null', () => {
    expect(schemaMessage.parse(avecSondage)).toEqual(avecSondage);
    expect(voteDe(resultats, moi)).toBe('00000000-0000-4000-8000-0000000000c2');
    expect(voteDe(resultats, '00000000-0000-4000-8000-000000000002')).toBeNull();
    expect(voteDe(resultats, undefined)).toBeNull();
  });

  it('remplacerMessage met à jour le sondage sans toucher aux autres', () => {
    const autre = message('00000000-0000-4000-8000-00000000000b', '2026-12-19T10:01:00.000Z');
    const ancien = {
      ...avecSondage,
      sondage: { options: resultats.options.map((o) => ({ ...o, votants: [] })) },
    };
    expect(remplacerMessage([ancien, autre], avecSondage)).toEqual([avecSondage, autre]);
    expect(remplacerMessage([autre], avecSondage)).toEqual([autre]);
  });

  it('retirerMessage enlève le message retiré, et lui seul', () => {
    const a = message('00000000-0000-4000-8000-00000000000a', '2026-12-19T10:00:00.000Z');
    const b = message('00000000-0000-4000-8000-00000000000b', '2026-12-19T10:01:00.000Z');
    expect(retirerMessage([a, b], a.id)).toEqual([b]);
    expect(retirerMessage([b], a.id)).toEqual([b]);
  });

  it('schemaMessageSupprime exige deux identifiants', () => {
    const corps = { groupeId: a0, messageId: a0 };
    expect(schemaMessageSupprime.safeParse(corps).success).toBe(true);
    expect(schemaMessageSupprime.safeParse({ ...corps, messageId: 'x' }).success).toBe(false);
    expect(schemaMessageSupprime.safeParse({ groupeId: a0 }).success).toBe(false);
  });
});
