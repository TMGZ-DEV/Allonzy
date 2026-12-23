// Propositions d'activité (T05.1, T05.2) dans l'onglet Agenda du groupe : vraies routes, API simulée.
import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import * as SecureStore from 'expo-secure-store';
import { fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';
import path from 'node:path';

import { horodatageAffiche } from './dates';
import { type ApiSimulee, ID_MOI, simulerApi } from './test/apiSimulee';
import { confirmer } from './test/gestes';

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
    { utilisateurId: ID_MOI, pseudo: 'lea', role: 'ADMIN' },
    { utilisateurId: SAM, pseudo: 'sam', role: 'MEMBRE' },
  ]);
});

describe('Propositions d’activité', () => {
  it('montre les propositions des membres avec le nom de leur auteur', async () => {
    api.propositions.set('groupe-1', [
      {
        id: 'p-1',
        titre: 'Onsen',
        description: 'Bain chaud après la rando',
        lieu: 'Hakone',
        position: null,
        auteur: { utilisateurId: SAM, pseudo: 'sam' },
        creeLe: '2026-04-13T16:02:00.000Z',
        peutSupprimer: false,
      },
    ]);
    await renderRouter(routes, { initialUrl: '/groupes/groupe-1/agenda' });
    expect(await screen.findByText('Onsen')).toBeTruthy();
    expect(screen.getByText('Hakone')).toBeTruthy();
    expect(screen.getByText('Bain chaud après la rando')).toBeTruthy();
    expect(
      screen.getByText(`Proposée par sam · ${horodatageAffiche('2026-04-13T16:02:00.000Z')}`),
    ).toBeTruthy();
    // Ni auteur ni admin d'après l'API : pas de suppression.
    expect(screen.queryByRole('button', { name: 'Supprimer Onsen' })).toBeNull();
  });

  it('supprime une proposition après confirmation (T05.2)', async () => {
    api.propositions.set('groupe-1', [
      {
        id: 'p-1',
        titre: 'Onsen',
        description: null,
        lieu: null,
        position: null,
        auteur: { utilisateurId: ID_MOI, pseudo: 'lea' },
        creeLe: '2026-04-13T16:02:00.000Z',
        peutSupprimer: true,
      },
    ]);
    await renderRouter(routes, { initialUrl: '/groupes/groupe-1/agenda' });
    await fireEvent.press(await screen.findByRole('button', { name: 'Supprimer Onsen' }));
    expect(await screen.findByText('Supprimer cette proposition ?')).toBeTruthy();
    expect(api.propositionsSupprimees).toEqual([]);
    await confirmer('Supprimer');
    expect(await screen.findByText('Aucune proposition')).toBeTruthy();
    expect(api.propositionsSupprimees).toEqual([['groupe-1', 'p-1']]);
  });

  it('ajoute une proposition avec seulement un titre, puis l’affiche dans la liste', async () => {
    await renderRouter(routes, { initialUrl: '/groupes/groupe-1/agenda' });
    expect(await screen.findByText('Aucune proposition')).toBeTruthy();
    await fireEvent.press(screen.getByText('Proposer une activité'));
    await fireEvent.changeText(await screen.findByLabelText('Titre'), '  Karaoké ');
    await fireEvent.press(screen.getByText('Proposer l’activité'));

    expect(await screen.findByText('Karaoké')).toBeTruthy();
    expect(screen.getByText(/^Proposée par Toi · \d\d:\d\d$/)).toBeTruthy();
    expect(api.propositionsRecues).toEqual([
      ['groupe-1', { titre: 'Karaoké', description: null, lieu: null, position: null }],
    ]);
  });

  it('exige un titre avant d’envoyer', async () => {
    await renderRouter(routes, { initialUrl: '/nouvelle-proposition/groupe-1' });
    await fireEvent.changeText(await screen.findByLabelText('Lieu (facultatif)'), 'Kyoto');
    await fireEvent.press(screen.getByText('Proposer l’activité'));
    expect(await screen.findByText('Donne un titre à la proposition')).toBeTruthy();
    expect(api.propositionsRecues).toEqual([]);
  });

  it('envoie le lieu et la description saisis', async () => {
    await renderRouter(routes, { initialUrl: '/nouvelle-proposition/groupe-1' });
    await fireEvent.changeText(await screen.findByLabelText('Titre'), 'Temple');
    await fireEvent.changeText(screen.getByLabelText('Lieu (facultatif)'), 'Kyoto');
    await fireEvent.changeText(screen.getByLabelText('Description (facultative)'), 'Le matin');
    await fireEvent.press(screen.getByText('Proposer l’activité'));
    await waitFor(() => {
      expect(api.propositionsRecues).toEqual([
        ['groupe-1', { titre: 'Temple', description: 'Le matin', lieu: 'Kyoto', position: null }],
      ]);
    });
  });
});
