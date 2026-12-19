// Liste des membres dans l'onglet Plus du groupe (T02.4) : vraies routes, API simulée.
import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import * as SecureStore from 'expo-secure-store';
import { fireEvent, renderRouter, screen } from 'expo-router/testing-library';
import path from 'node:path';

import { type ApiSimulee, simulerApi } from './test/apiSimulee';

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
});

describe('Membres du groupe', () => {
  it('liste les membres avec leurs initiales et signale l’administrateur', async () => {
    api.membres.set('groupe-1', [
      { utilisateurId: 'u-lea', pseudo: 'lea', role: 'ADMIN' },
      { utilisateurId: 'u-sam', pseudo: 'sam', role: 'MEMBRE' },
    ]);
    await renderRouter(routes, { initialUrl: '/groupes/groupe-1/plus' });

    expect(await screen.findByText('sam')).toBeTruthy();
    expect(screen.getByText('lea')).toBeTruthy();
    expect(screen.getAllByText('Administrateur')).toHaveLength(1);
    expect(screen.getByText('L')).toBeTruthy();
    expect(screen.getByText('S')).toBeTruthy();
    expect(api.appels()).toContain('/groupes/groupe-1/membres');
  });

  it('montre un membre ajouté au retour de l’écran d’invitation', async () => {
    api.pseudosExistants.add('tom');
    api.membres.set('groupe-1', [{ utilisateurId: 'u-lea', pseudo: 'lea', role: 'ADMIN' }]);
    await renderRouter(routes, { initialUrl: '/groupes/groupe-1/plus' });
    expect(await screen.findByText('lea')).toBeTruthy();

    await fireEvent.press(screen.getByText('Inviter des membres'));
    await fireEvent.changeText(await screen.findByLabelText('Pseudo'), 'tom');
    await fireEvent.press(screen.getByText('Ajouter au groupe'));
    expect(await screen.findByText('tom fait maintenant partie du groupe.')).toBeTruthy();

    await fireEvent.press(screen.getByText('‹ Retour'));
    expect(await screen.findByText('tom')).toBeTruthy();
  });

  it('affiche le refus de l’API à un non-membre', async () => {
    await renderRouter(routes, { initialUrl: '/groupes/groupe-2/plus' });
    expect(await screen.findByText('Tu n’as pas accès à ce groupe.')).toBeTruthy();
    expect(screen.queryByText('Administrateur')).toBeNull();
  });
});
