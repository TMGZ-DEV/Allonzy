// Le simulacre d'expo-constants ne lit que app.json : on y ajoute l'adresse
// de l'API que app.config.ts fournit à l'app (les appels restent simulés).
import { jest } from '@jest/globals';

jest.mock('expo-constants', () => {
  const reel = jest.requireActual<{ default: { expoConfig?: Record<string, unknown> } }>(
    'expo-constants',
  );
  const expoConfig = { ...reel.default.expoConfig, extra: { urlApi: 'http://api.test/api/v1' } };
  return { __esModule: true, default: { ...reel.default, expoConfig } };
});
