// Notifications push (T11.0) : autorisation au bon moment, jeton relié au compte, réglage par
// groupe. Vraies routes, API simulée, module natif expo-notifications simulé (jest.setup.ts).
import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import Constants from 'expo-constants';
import * as Notifications from 'expo-notifications';
import * as SecureStore from 'expo-secure-store';
import { fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';
import path from 'node:path';

import { lireProjectId, oublierDemandeNotifications } from './notifications/appareil';
import { type ApiSimulee, ID_MOI, simulerApi } from './test/apiSimulee';

jest.mock('expo-secure-store', () => {
  const valeurs = new Map<string, string>();
  return {
    getItemAsync: (cle: string) => Promise.resolve(valeurs.get(cle) ?? null),
    setItemAsync: (cle: string, valeur: string) => {
      valeurs.set(cle, valeur);
      return Promise.resolve();
    },
    deleteItemAsync: (cle: string) => {
      valeurs.delete(cle);
      return Promise.resolve();
    },
  };
});

const routes = path.join(__dirname, 'app');
const JETON = 'ExponentPushToken[telephone-test]';
const extra = Constants.expoConfig?.extra as Record<string, unknown>;
const permission = (granted: boolean, canAskAgain = true) =>
  // Seuls `granted` et `canAskAgain` sont lus par l'app.
  ({ granted, canAskAgain }) as unknown as Awaited<
    ReturnType<typeof Notifications.getPermissionsAsync>
  >;
let api: ApiSimulee;

beforeEach(async () => {
  api = simulerApi();
  global.fetch = api.fetch;
  await SecureStore.setItemAsync('allonzy.jetonRafraichissement', 'rafraichissement-0');
  api.jetonsValides.add('rafraichissement-0');
  api.membres.set('groupe-1', [{ utilisateurId: ID_MOI, pseudo: 'lea', role: 'ADMIN' }]);
  extra.eas = { projectId: 'projet-test' };
  oublierDemandeNotifications();
  jest.mocked(Notifications.getPermissionsAsync).mockResolvedValue(permission(false));
  jest.mocked(Notifications.requestPermissionsAsync).mockResolvedValue(permission(true));
  jest.mocked(Notifications.getExpoPushTokenAsync).mockResolvedValue({ type: 'expo', data: JETON });
});

afterEach(() => {
  delete extra.eas;
  jest.mocked(Notifications.requestPermissionsAsync).mockClear();
  jest.mocked(Notifications.getExpoPushTokenAsync).mockClear();
});

describe('Notifications', () => {
  it('ne pose pas la question au lancement, seulement à l’ouverture d’un groupe', async () => {
    await renderRouter(routes, { initialUrl: '/' });
    await screen.findByText('Mes groupes');
    expect(Notifications.requestPermissionsAsync).not.toHaveBeenCalled();
    expect(api.appareils.size).toBe(0);

    await renderRouter(routes, { initialUrl: '/groupes/groupe-1/plus' });
    await waitFor(() => {
      expect(api.appareils.has(JETON)).toBe(true);
    });
    expect(Notifications.requestPermissionsAsync).toHaveBeenCalledTimes(1);
    expect(Notifications.getExpoPushTokenAsync).toHaveBeenCalledWith({ projectId: 'projet-test' });
  });

  it('échec à l’obtention du jeton : la question est reposée à la prochaine ouverture', async () => {
    jest
      .mocked(Notifications.getExpoPushTokenAsync)
      .mockRejectedValueOnce(new Error('réseau'))
      .mockResolvedValue({ type: 'expo', data: JETON });
    await renderRouter(routes, { initialUrl: '/groupes/groupe-1/plus' });
    await waitFor(() => {
      expect(Notifications.getExpoPushTokenAsync).toHaveBeenCalledTimes(1);
    });
    expect(api.appareils.size).toBe(0);
    await renderRouter(routes, { initialUrl: '/groupes/groupe-1/plus' });
    await waitFor(() => {
      expect(api.appareils.has(JETON)).toBe(true);
    });
  });

  it('autorisation refusée : aucun jeton, et la question n’est pas reposée', async () => {
    jest.mocked(Notifications.requestPermissionsAsync).mockResolvedValue(permission(false, false));
    await renderRouter(routes, { initialUrl: '/groupes/groupe-1/plus' });
    await screen.findByText('Notifications de ce groupe');
    await waitFor(() => {
      expect(Notifications.requestPermissionsAsync).toHaveBeenCalledTimes(1);
    });
    expect(Notifications.getExpoPushTokenAsync).not.toHaveBeenCalled();
    expect(api.appareils.size).toBe(0);
  });

  it('déjà autorisées : le téléphone est relié au compte dès l’ouverture de la session', async () => {
    jest.mocked(Notifications.getPermissionsAsync).mockResolvedValue(permission(true));
    await renderRouter(routes, { initialUrl: '/' });
    await waitFor(() => {
      expect(api.appareils.has(JETON)).toBe(true);
    });
    expect(Notifications.requestPermissionsAsync).not.toHaveBeenCalled();
  });

  it('sans projet EAS configuré, l’app marche sans notifications', async () => {
    delete extra.eas;
    jest.mocked(Notifications.getPermissionsAsync).mockResolvedValue(permission(true));
    await renderRouter(routes, { initialUrl: '/groupes/groupe-1/plus' });
    await screen.findByText('Notifications de ce groupe');
    expect(Notifications.getExpoPushTokenAsync).not.toHaveBeenCalled();
    expect(api.appareils.size).toBe(0);
  });

  it('coupe puis rallume les notifications du groupe depuis l’onglet Plus', async () => {
    await renderRouter(routes, { initialUrl: '/groupes/groupe-1/plus' });
    expect(await screen.findByText('Activées sur ce compte')).toBeTruthy();
    const interrupteur = screen.getByLabelText('Recevoir les notifications de ce groupe');
    await fireEvent(interrupteur, 'valueChange', false);
    expect(await screen.findByText('Coupées')).toBeTruthy();
    expect(api.notificationsCoupees.has('groupe-1')).toBe(true);

    await fireEvent(
      screen.getByLabelText('Recevoir les notifications de ce groupe'),
      'valueChange',
      true,
    );
    expect(await screen.findByText('Activées sur ce compte')).toBeTruthy();
    expect(api.notificationsCoupees.has('groupe-1')).toBe(false);
  });

  it('lit le projet EAS seulement s’il est renseigné', () => {
    expect(lireProjectId(undefined)).toBeNull();
    expect(lireProjectId({ eas: {} })).toBeNull();
    expect(lireProjectId({ eas: { projectId: '' } })).toBeNull();
    expect(lireProjectId({ eas: { projectId: 'abc' } })).toBe('abc');
  });
});
