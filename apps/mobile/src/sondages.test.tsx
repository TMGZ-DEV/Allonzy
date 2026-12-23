// Sondages de la messagerie (T03.4) : création, vote, changement de vote et résultats en direct ; vraies routes, API et temps réel simulés.
import { type Message } from '@allonzy/shared';
import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import * as SecureStore from 'expo-secure-store';
import { act, fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';
import path from 'node:path';

import { type ApiSimulee, ID_MOI, simulerApi } from './test/apiSimulee';
import { confirmer } from './test/gestes';
import { ServeurTempsReelSimule } from './test/serveurTempsReelSimule';

const GROUPE = '00000000-0000-4000-8000-0000000000a1';
const HUGO = '00000000-0000-4000-8000-00000000000b';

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

// Serveur temps réel simulé à la place de Socket.IO (préfixe `mock` exigé par jest.mock).
let mockServeur: ServeurTempsReelSimule;
jest.mock('socket.io-client', () => ({
  io: (...args: Parameters<ServeurTempsReelSimule['fabrique']>) => mockServeur.fabrique(...args),
}));

const routes = path.join(__dirname, 'app');
let api: ApiSimulee;

beforeEach(async () => {
  api = simulerApi();
  global.fetch = api.fetch;
  await SecureStore.setItemAsync('allonzy.jetonRafraichissement', 'rafraichissement-0');
  api.jetonsValides.add('rafraichissement-0');
  api.membres.set(GROUPE, [
    { utilisateurId: ID_MOI, pseudo: 'lea', role: 'ADMIN' },
    { utilisateurId: HUGO, pseudo: 'hugo', role: 'MEMBRE' },
  ]);
  mockServeur = new ServeurTempsReelSimule();
  mockServeur.accepter = (jeton) => api.accesValides.has(jeton);
  mockServeur.groupesAutorises.add(GROUPE);
});

const SONDAGE = '00000000-0000-4000-8000-0000000000d1';
const PIZZA = '00000000-0000-4000-8000-0000000000e1';
const SUSHI = '00000000-0000-4000-8000-0000000000e2';

const sondageDeHugo = (votantsPizza: string[] = [], votantsSushi: string[] = []): Message => ({
  id: SONDAGE,
  groupeId: GROUPE,
  contenu: 'On mange où ?',
  creeLe: new Date().toISOString(),
  auteur: { utilisateurId: HUGO, pseudo: 'hugo' },
  sondage: {
    options: [
      { id: PIZZA, libelle: 'Pizza', votants: votantsPizza },
      { id: SUSHI, libelle: 'Sushi', votants: votantsSushi },
    ],
  },
});

async function ouvrir() {
  await renderRouter(routes, { initialUrl: `/groupes/${GROUPE}/messages` });
}

const option = (nom: RegExp) => screen.getByRole('radio', { name: nom });

describe('sondages de la messagerie', () => {
  it('crée un sondage avec une question et des options, puis l’affiche', async () => {
    await ouvrir();
    await screen.findByText('Aucun message');
    await fireEvent.press(screen.getByRole('button', { name: 'Sondage' }));

    const publier = () => screen.getByRole('button', { name: 'Publier le sondage' });
    expect(publier().props.accessibilityState).toMatchObject({ disabled: true });
    await fireEvent.changeText(screen.getByLabelText('Question'), 'On mange où ?');
    await fireEvent.changeText(screen.getByLabelText('Option 1'), 'Pizza');
    await fireEvent.changeText(screen.getByLabelText('Option 2'), 'pizza');
    expect(screen.getByText('Deux options sont identiques')).toBeTruthy();
    expect(publier().props.accessibilityState).toMatchObject({ disabled: true });
    await fireEvent.changeText(screen.getByLabelText('Option 2'), 'Sushi');
    await fireEvent.press(screen.getByText('Ajouter une option'));
    await fireEvent.changeText(screen.getByLabelText('Option 3'), 'Tapas');
    await fireEvent.press(publier());

    expect(await screen.findByText('On mange où ?')).toBeTruthy();
    expect(api.messages.get(GROUPE)?.[0]?.sondage?.options.map((o) => o.libelle)).toEqual([
      'Pizza',
      'Sushi',
      'Tapas',
    ]);
    expect(option(/^Tapas, 0 vote$/)).toBeTruthy();
  });

  it('republie sans doublon un sondage dont la réponse s’est perdue', async () => {
    await ouvrir();
    await screen.findByText('Aucun message');
    await fireEvent.press(screen.getByRole('button', { name: 'Sondage' }));
    await fireEvent.changeText(screen.getByLabelText('Question'), 'On part quand ?');
    await fireEvent.changeText(screen.getByLabelText('Option 1'), 'Vendredi');
    await fireEvent.changeText(screen.getByLabelText('Option 2'), 'Samedi');
    api.messagerieEnPanne = 'reponsePerdue';
    await fireEvent.press(screen.getByText('Publier le sondage'));
    expect(await screen.findByText('Erreur interne.')).toBeTruthy();

    api.messagerieEnPanne = false;
    await fireEvent.press(screen.getByText('Publier le sondage'));
    expect(await screen.findByText('On part quand ?')).toBeTruthy();
    expect(api.messages.get(GROUPE)).toHaveLength(1);
  });

  it('limite le sondage à 6 options et en garde au moins 2', async () => {
    await ouvrir();
    await screen.findByText('Aucun message');
    await fireEvent.press(screen.getByRole('button', { name: 'Sondage' }));
    expect(screen.queryByText(/^Retirer l’option/)).toBeNull();
    for (let i = 0; i < 4; i += 1) await fireEvent.press(screen.getByText('Ajouter une option'));
    expect(screen.getByLabelText('Option 6')).toBeTruthy();
    expect(screen.queryByText('Ajouter une option')).toBeNull();
    await fireEvent.press(screen.getByText('Retirer l’option 6'));
    expect(screen.queryByLabelText('Option 6')).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Retour aux messages' }));
    expect(await screen.findByText('Aucun message')).toBeTruthy();
    expect(api.messagesRecus).toEqual([]);
  });

  it('vote, puis change son vote', async () => {
    api.messages.set(GROUPE, [sondageDeHugo([HUGO])]);
    await ouvrir();
    expect(await screen.findByText('On mange où ?')).toBeTruthy();
    expect(option(/^Pizza, 1 vote$/).props.accessibilityState).toMatchObject({ checked: false });
    // Un vote sur l'option, un au total.
    expect(screen.getAllByText('1 vote')).toHaveLength(2);

    await fireEvent.press(option(/^Sushi/));
    await waitFor(() => {
      expect(option(/^Sushi, 1 vote$/).props.accessibilityState).toMatchObject({ checked: true });
    });
    expect(screen.getByText('Sushi · ton choix')).toBeTruthy();

    await fireEvent.press(option(/^Pizza/));
    await waitFor(() => {
      expect(option(/^Pizza, 2 votes$/).props.accessibilityState).toMatchObject({ checked: true });
    });
    expect(option(/^Sushi, 0 vote$/)).toBeTruthy();
    expect(screen.getAllByText('2 votes')).toHaveLength(2);
    expect(api.votesRecus).toEqual([
      [SONDAGE, SUSHI],
      [SONDAGE, PIZZA],
    ]);
  });

  it('signale un vote qui n’a pas pu partir', async () => {
    api.messages.set(GROUPE, [sondageDeHugo()]);
    await ouvrir();
    await screen.findByText('On mange où ?');
    api.messagerieEnPanne = true;
    await fireEvent.press(option(/^Pizza/));
    expect(await screen.findByText('Erreur interne.')).toBeTruthy();
    expect(option(/^Pizza, 0 vote$/).props.accessibilityState).toMatchObject({ checked: false });
  });

  it('met à jour les résultats en direct quand un autre membre vote', async () => {
    api.messages.set(GROUPE, [sondageDeHugo()]);
    await ouvrir();
    await screen.findByText('On mange où ?');
    await waitFor(() => {
      expect(mockServeur.socket.salons()).toEqual([GROUPE]);
    });

    await act(() => {
      mockServeur.socket.recevoir('message:modifie', sondageDeHugo([], [HUGO]));
    });

    expect(await screen.findByRole('radio', { name: /^Sushi, 1 vote$/ })).toBeTruthy();
    expect(screen.queryByText(/ton choix$/)).toBeNull();
  });

  it('appui long sur une option de son sondage : le retire après confirmation (T03.3)', async () => {
    const mien = { ...sondageDeHugo(), auteur: { utilisateurId: ID_MOI, pseudo: 'lea' } };
    api.messages.set(GROUPE, [mien]);
    await ouvrir();
    await screen.findByText('On mange où ?');

    await fireEvent(option(/^Pizza/), 'longPress');
    await confirmer('Supprimer');

    await waitFor(() => {
      expect(screen.queryByText('On mange où ?')).toBeNull();
    });
    expect(api.votesRecus).toEqual([]);
  });

  it('appui long sur le sondage d’un autre : ni vote ni suppression proposée', async () => {
    api.messages.set(GROUPE, [sondageDeHugo()]);
    await ouvrir();
    await screen.findByText('On mange où ?');

    await fireEvent(option(/^Pizza/), 'longPress');

    expect(screen.queryByText('Supprimer ce message ?')).toBeNull();
  });
});
