import { describe, expect, it } from '@jest/globals';

import configuration from '../../app.json';
import eas from '../../eas.json';

// Mises à jour à distance (T16.3, docs/infra/mises-a-jour-app.md).
describe('EAS Update', () => {
  it('version d’exécution liée à la version native : jamais de mise à jour incompatible', () => {
    expect(configuration.expo.runtimeVersion).toEqual({ policy: 'appVersion' });
  });

  it('un canal par environnement, chacun avec son API', () => {
    expect(eas.build.dev).toMatchObject({ channel: 'dev', env: { APP_ENV: 'dev' } });
    expect(eas.build.preview).toMatchObject({ channel: 'preview', env: { APP_ENV: 'dev' } });
    expect(eas.build.production).toMatchObject({
      channel: 'production',
      env: { APP_ENV: 'production' },
    });
  });
});
