// Liste personnelle (T06.4), ouverte depuis l'onglet Plus d'un groupe ou depuis le profil : vraies routes, API simulée.
import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import * as SecureStore from 'expo-secure-store';
import { fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';
import path from 'node:path';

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
let api: ApiSimulee;

beforeEach(async () => {
  api = simulerApi();
  global.fetch = api.fetch;
  await SecureStore.setItemAsync('allonzy.jetonRafraichissement', 'rafraichissement-0');
  api.jetonsValides.add('rafraichissement-0');
  api.membres.set('groupe-1', [{ utilisateurId: ID_MOI, pseudo: 'lea', role: 'ADMIN' }]);
});

function cochee(ligne: { props: { accessibilityState?: { checked?: boolean } } }) {
  return ligne.props.accessibilityState?.checked;
}

describe('Liste personnelle', () => {
  it('s’ouvre depuis l’onglet Plus d’un groupe', async () => {
    await renderRouter(routes, { initialUrl: '/groupes/groupe-1/plus' });
    await fireEvent.press(await screen.findByText('Ma liste personnelle'));
    expect(await screen.findByText('Liste vide')).toBeTruthy();
    expect(screen).toHavePathname('/ma-liste');
    expect(api.appels().some((c) => c.endsWith('/liste-personnelle'))).toBe(true);
  });

  it('s’ouvre depuis le profil, avec les mêmes éléments', async () => {
    api.elementsPersonnels.push({
      id: 'perso-0',
      libelle: 'Passeport',
      creeLe: '2026-04-01T08:00:00.000Z',
      fait: false,
    });
    await renderRouter(routes, { initialUrl: '/profil' });
    await fireEvent.press(await screen.findByText('Ma liste personnelle'));
    expect(await screen.findByText('Passeport')).toBeTruthy();
  });

  it('ajoute, coche puis retire un élément', async () => {
    await renderRouter(routes, { initialUrl: '/ma-liste' });
    await screen.findByText('Liste vide');
    await fireEvent.changeText(screen.getByLabelText('Nouvel élément'), ' Chargeur ');
    await fireEvent.press(screen.getByText('Ajouter'));
    expect(await screen.findByText('Chargeur')).toBeTruthy();
    expect(screen.getByLabelText('Nouvel élément').props.value).toBe('');
    expect(api.elementsPersonnels.map((e) => e.libelle)).toEqual(['Chargeur']);

    await fireEvent.press(screen.getByText('Chargeur'));
    await waitFor(() => {
      expect(api.elementsPersonnels[0]?.fait).toBe(true);
    });
    await waitFor(() => {
      expect(cochee(screen.getByRole('checkbox', { name: /Chargeur/ }))).toBe(true);
    });

    await fireEvent.press(screen.getByLabelText('Retirer Chargeur'));
    expect(await screen.findByText('Liste vide')).toBeTruthy();
    expect(api.elementsPersonnels).toEqual([]);
  });

  it('exige un libellé, sans appel à l’API', async () => {
    await renderRouter(routes, { initialUrl: '/ma-liste' });
    await screen.findByText('Liste vide');
    await fireEvent.changeText(screen.getByLabelText('Nouvel élément'), '   ');
    await fireEvent.press(screen.getByText('Ajouter'));
    expect(await screen.findByText('Écris l’élément à ajouter')).toBeTruthy();
    expect(api.appels().some((c) => c.endsWith('/liste-personnelle/elements'))).toBe(false);
  });
});
