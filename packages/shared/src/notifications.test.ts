import { describe, expect, it } from 'vitest';

import {
  schemaDeconnexion,
  schemaEnregistrementAppareil,
  schemaReglageNotifications,
} from './notifications';

describe('notifications', () => {
  it('accepte les jetons Expo et refuse le reste', () => {
    for (const jeton of ['ExponentPushToken[xxxxAAA_-1]', 'ExpoPushToken[abc]']) {
      expect(schemaEnregistrementAppareil.safeParse({ jeton }).success).toBe(true);
    }
    for (const jeton of [
      '',
      'abc',
      'ExponentPushToken[]',
      'ExponentPushToken[a b]',
      'x'.repeat(201),
    ]) {
      expect(schemaEnregistrementAppareil.safeParse({ jeton }).success).toBe(false);
    }
    expect(
      schemaEnregistrementAppareil.safeParse({ jeton: 'ExpoPushToken[a]', autre: 1 }).success,
    ).toBe(false);
  });

  it('rend le jeton de l’appareil facultatif à la déconnexion', () => {
    expect(schemaDeconnexion.safeParse({ jetonRafraichissement: 'r' }).success).toBe(true);
    expect(
      schemaDeconnexion.safeParse({ jetonRafraichissement: 'r', jetonAppareil: 'ExpoPushToken[a]' })
        .success,
    ).toBe(true);
    expect(
      schemaDeconnexion.safeParse({ jetonRafraichissement: 'r', jetonAppareil: 'x' }).success,
    ).toBe(false);
  });

  it('exige un booléen pour couper les notifications', () => {
    expect(schemaReglageNotifications.safeParse({ coupees: true }).success).toBe(true);
    expect(schemaReglageNotifications.safeParse({ coupees: 'oui' }).success).toBe(false);
    expect(schemaReglageNotifications.safeParse({}).success).toBe(false);
  });
});
