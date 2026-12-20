// Propositions d'activité (T05.1, T05.2) dans l'onglet Agenda du groupe : vraies routes, API simulée.
import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import * as SecureStore from 'expo-secure-store';
import { fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';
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
        auteur: { utilisateurId: SAM, pseudo: 'sam' },
        creeLe: '2026-04-13T16:02:00.000Z',
        peutSupprimer: false,
      },
    ]);
    await renderRouter(routes, { initialUrl: '/groupes/groupe-1/agenda' });
    expect(await screen.findByText('Onsen')).toBeTruthy();
    expect(screen.getByText('Hakone')).toBeTruthy();
    expect(screen.getByText('Bain chaud après la rando')).toBeTruthy();
    expect(screen.getByText(/^Proposée par sam · /)).toBeTruthy();
  });

  it('ajoute une proposition avec seulement un titre, puis l’affiche dans la liste', async () => {
    await renderRouter(routes, { initialUrl: '/groupes/groupe-1/agenda' });
    expect(await screen.findByText('Aucune proposition')).toBeTruthy();
    await fireEvent.press(screen.getByText('Proposer une activité'));
    await fireEvent.changeText(await screen.findByLabelText('Titre'), '  Karaoké ');
    await fireEvent.press(screen.getByText('Proposer l’activité'));

    expect(await screen.findByText('Karaoké')).toBeTruthy();
    expect(screen.getByText(/^Proposée par toi · /)).toBeTruthy();
    expect(api.propositionsRecues).toEqual([
      ['groupe-1', { titre: 'Karaoké', description: null, lieu: null }],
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
        ['groupe-1', { titre: 'Temple', description: 'Le matin', lieu: 'Kyoto' }],
      ]);
    });
  });

  describe('suppression', () => {
    const proposition = (id: string, titre: string, peutSupprimer: boolean) => ({
      id,
      titre,
      description: null,
      lieu: null,
      auteur: { utilisateurId: SAM, pseudo: 'sam' },
      creeLe: '2026-04-13T16:02:00.000Z',
      peutSupprimer,
    });

    it('supprime une proposition après confirmation, qui disparaît de la liste', async () => {
      api.propositions.set('groupe-1', [
        proposition('p-1', 'Onsen', true),
        proposition('p-2', 'Musée', false),
      ]);
      await renderRouter(routes, { initialUrl: '/groupes/groupe-1/agenda' });
      expect(await screen.findByText('Onsen')).toBeTruthy();
      await fireEvent.press(screen.getByText('Supprimer'));
      expect(screen.getByText('Supprimer cette proposition ?')).toBeTruthy();
      await fireEvent.press(screen.getByText('Oui, supprimer'));

      await waitFor(() => {
        expect(screen.queryByText('Onsen')).toBeNull();
      });
      expect(screen.getByText('Musée')).toBeTruthy();
      expect(api.propositionsSupprimees).toEqual([['groupe-1', 'p-1']]);
    });

    it('n’envoie rien si la suppression est annulée', async () => {
      api.propositions.set('groupe-1', [proposition('p-1', 'Onsen', true)]);
      await renderRouter(routes, { initialUrl: '/groupes/groupe-1/agenda' });
      await fireEvent.press(await screen.findByText('Supprimer'));
      await fireEvent.press(screen.getByText('Annuler'));
      expect(screen.queryByText('Supprimer cette proposition ?')).toBeNull();
      expect(screen.getByText('Onsen')).toBeTruthy();
      expect(api.propositionsSupprimees).toEqual([]);
    });

    it('n’offre pas la suppression des propositions que le lecteur ne peut pas supprimer', async () => {
      api.propositions.set('groupe-1', [proposition('p-1', 'Onsen', false)]);
      await renderRouter(routes, { initialUrl: '/groupes/groupe-1/agenda' });
      expect(await screen.findByText('Onsen')).toBeTruthy();
      expect(screen.queryByText('Supprimer')).toBeNull();
    });

    it('relit la liste si la proposition a déjà été supprimée par un autre membre', async () => {
      api.propositions.set('groupe-1', [proposition('p-1', 'Onsen', true)]);
      await renderRouter(routes, { initialUrl: '/groupes/groupe-1/agenda' });
      await fireEvent.press(await screen.findByText('Supprimer'));
      // Supprimée entre-temps par un autre membre.
      api.propositions.set('groupe-1', []);
      await fireEvent.press(screen.getByText('Oui, supprimer'));
      expect(await screen.findByText('Aucune proposition')).toBeTruthy();
      expect(api.propositionsSupprimees).toEqual([]);
    });

    it('affiche le refus de l’API et garde la proposition', async () => {
      api.propositions.set('groupe-1', [proposition('p-1', 'Onsen', true)]);
      await renderRouter(routes, { initialUrl: '/groupes/groupe-1/agenda' });
      await fireEvent.press(await screen.findByText('Supprimer'));
      // Droits retirés entre-temps (l'API simulée refuse alors la suppression).
      api.propositions.set('groupe-1', [proposition('p-1', 'Onsen', false)]);
      await fireEvent.press(screen.getByText('Oui, supprimer'));
      expect(
        await screen.findByText(
          'Seul l’auteur de la proposition ou l’administrateur peut la supprimer.',
        ),
      ).toBeTruthy();
      expect(screen.getByText('Onsen')).toBeTruthy();
      expect(api.propositionsSupprimees).toEqual([]);
    });
  });
});
