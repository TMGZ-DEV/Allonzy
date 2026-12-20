// Liste commune du groupe (T06.3), ouverte depuis l'onglet Plus : vraies routes, API simulée.
import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import * as SecureStore from 'expo-secure-store';
import { fireEvent, renderRouter, screen } from 'expo-router/testing-library';
import path from 'node:path';

import { type ApiSimulee, ID_MOI, simulerApi } from './test/apiSimulee';

const SAM = '00000000-0000-4000-8000-00000000000a';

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
let api: ApiSimulee;

beforeEach(async () => {
  api = simulerApi();
  global.fetch = api.fetch;
  await SecureStore.setItemAsync('allonzy.jetonRafraichissement', 'rafraichissement-0');
  api.jetonsValides.add('rafraichissement-0');
  api.membres.set('groupe-1', [
    { utilisateurId: SAM, pseudo: 'sam', role: 'ADMIN' },
    { utilisateurId: ID_MOI, pseudo: 'lea', role: 'MEMBRE' },
  ]);
});

describe('Liste commune', () => {
  it('s’ouvre depuis l’onglet Plus, pour un simple membre aussi', async () => {
    await renderRouter(routes, { initialUrl: '/groupes/groupe-1/plus' });
    await fireEvent.press(await screen.findByText('Liste commune'));
    expect(await screen.findByText('Liste vide')).toBeTruthy();
    expect(api.appels().some((c) => c.endsWith('/groupes/groupe-1/liste'))).toBe(true);
  });

  it('refuse la liste d’un groupe dont on n’est pas membre', async () => {
    await renderRouter(routes, { initialUrl: '/liste/groupe-inconnu' });
    expect(await screen.findByText(/pas accès à ce groupe/)).toBeTruthy();
    expect(screen.queryByText('Liste vide')).toBeNull();
  });
});
