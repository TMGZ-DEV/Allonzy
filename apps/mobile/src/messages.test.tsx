// Messagerie du groupe (T03.1, T03.2, T03.3) : historique paginé, envoi, affichage de l'auteur et de l'heure, réception en direct ; vraies routes, API et temps réel simulés.
import { type Message, MESSAGES_PAR_PAGE } from '@allonzy/shared';
import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import * as SecureStore from 'expo-secure-store';
import { act, fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';
import path from 'node:path';

import { horodatageAffiche } from './dates';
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

const deHugo = (contenu: string, creeLe = new Date().toISOString()): Message => ({
  id: '00000000-0000-4000-8000-0000000000c1',
  groupeId: GROUPE,
  contenu,
  creeLe,
  auteur: { utilisateurId: HUGO, pseudo: 'hugo' },
});

async function ouvrir() {
  await renderRouter(routes, { initialUrl: `/groupes/${GROUPE}/messages` });
}

async function ecrire(texte: string) {
  await fireEvent.changeText(await screen.findByLabelText('Écrire un message'), texte);
}

describe('messagerie du groupe', () => {
  it('invite à lancer la conversation quand il n’y a aucun message', async () => {
    await ouvrir();
    expect(await screen.findByText('Aucun message')).toBeTruthy();
    expect(screen.getByText('Lance la conversation !')).toBeTruthy();
  });

  it('affiche l’auteur et l’heure des messages des autres', async () => {
    const creeLe = '2027-04-13T16:02:00.000Z';
    api.messages.set(GROUPE, [deHugo('L’appart est réservé !', creeLe)]);
    await ouvrir();
    expect(await screen.findByText('L’appart est réservé !')).toBeTruthy();
    expect(
      screen.getByLabelText(`hugo, ${horodatageAffiche(creeLe)} : L’appart est réservé !`),
    ).toBeTruthy();
  });

  it('envoie un message, puis l’affiche avec son heure', async () => {
    await ouvrir();
    await screen.findByText('Aucun message');
    await ecrire('  On réserve le tram 28 ?  ');
    await fireEvent.press(screen.getByRole('button', { name: 'Envoyer' }));

    expect(await screen.findByText('On réserve le tram 28 ?')).toBeTruthy();
    expect(api.messagesRecus).toEqual([[GROUPE, 'On réserve le tram 28 ?']]);
    const envoye = api.messages.get(GROUPE)?.[0];
    expect(await screen.findByText(horodatageAffiche(envoye?.creeLe ?? ''))).toBeTruthy();
    expect(
      await screen.findByLabelText(
        `Toi, ${horodatageAffiche(envoye?.creeLe ?? '')} : On réserve le tram 28 ?`,
      ),
    ).toBeTruthy();
    expect(screen.getByLabelText('Écrire un message').props.value).toBe('');
  });

  it('n’envoie pas un message vide et limite la saisie à 2 000 caractères', async () => {
    await ouvrir();
    await screen.findByText('Aucun message');
    const champ = screen.getByLabelText('Écrire un message');
    expect(champ.props.maxLength).toBe(2000);
    await ecrire('   ');
    await fireEvent.press(screen.getByRole('button', { name: 'Envoyer' }));
    expect(screen.getByRole('button', { name: 'Envoyer' }).props.accessibilityState).toMatchObject({
      disabled: true,
    });
    expect(api.messagesRecus).toEqual([]);
  });

  it('garde un message non envoyé et le renvoie avec « Réessayer »', async () => {
    api.messagerieEnPanne = true;
    await ouvrir();
    await screen.findByText('Aucun message');
    await ecrire('Rendez-vous à 9 h');
    await fireEvent.press(screen.getByRole('button', { name: 'Envoyer' }));
    expect(await screen.findByText('Réessayer')).toBeTruthy();
    expect(screen.getByText('Rendez-vous à 9 h')).toBeTruthy();

    api.messagerieEnPanne = false;
    await fireEvent.press(screen.getByText('Réessayer'));
    await waitFor(() => {
      expect(screen.queryByText('Réessayer')).toBeNull();
    });
    expect(screen.getAllByText('Rendez-vous à 9 h')).toHaveLength(1);
    expect(api.messagesRecus).toEqual([[GROUPE, 'Rendez-vous à 9 h']]);
  });

  it('refus définitif : pas de « Réessayer », « Retirer » rend le texte à la saisie', async () => {
    api.messagerieEnPanne = 'refus';
    await ouvrir();
    await screen.findByText('Aucun message');
    await ecrire('Je viens aussi');
    await fireEvent.press(screen.getByRole('button', { name: 'Envoyer' }));
    expect(await screen.findByText('Non envoyé : Tu n’as pas accès à ce groupe. ·')).toBeTruthy();
    expect(screen.queryByText('Réessayer')).toBeNull();

    await fireEvent.press(screen.getByText('Retirer'));
    await waitFor(() => {
      expect(screen.queryByText(/Retirer/)).toBeNull();
    });
    expect(screen.getByLabelText('Écrire un message').props.value).toBe('Je viens aussi');
    expect(api.messagesRecus).toEqual([]);
  });

  it('réponse perdue après enregistrement : « Réessayer » ne double pas le message', async () => {
    api.messagerieEnPanne = 'reponsePerdue';
    await ouvrir();
    await screen.findByText('Aucun message');
    await ecrire('Billets pris');
    await fireEvent.press(screen.getByRole('button', { name: 'Envoyer' }));
    expect(await screen.findByText('Réessayer')).toBeTruthy();

    api.messagerieEnPanne = false;
    await fireEvent.press(screen.getByText('Réessayer'));
    await waitFor(() => {
      expect(screen.queryByText('Réessayer')).toBeNull();
    });
    expect(screen.getAllByText('Billets pris')).toHaveLength(1);
    expect(api.messages.get(GROUPE)).toHaveLength(1);
  });

  it('reçoit en direct le message d’un autre membre, sans rechargement', async () => {
    await ouvrir();
    await screen.findByText('Aucun message');
    await waitFor(() => {
      expect(mockServeur.socket.salons()).toEqual([GROUPE]);
    });
    const lecturesAvant = api.appels().filter((a) => a.endsWith('/messages')).length;

    await act(() => {
      mockServeur.socket.recevoir('message:nouveau', deHugo('Trop bien merci'));
    });

    expect(await screen.findByText('Trop bien merci')).toBeTruthy();
    expect(screen.getByLabelText(/^hugo, .* : Trop bien merci$/)).toBeTruthy();
    expect(api.appels().filter((a) => a.endsWith('/messages'))).toHaveLength(lecturesAvant);
  });

  describe('retrait d’un message (T03.3)', () => {
    const MIEN = '00000000-0000-4000-8000-0000000000d1';
    const deMoi = (contenu: string): Message => ({
      id: MIEN,
      groupeId: GROUPE,
      contenu,
      creeLe: new Date().toISOString(),
      auteur: { utilisateurId: ID_MOI, pseudo: 'lea' },
    });

    it('appui long sur son message, confirmation : il disparaît', async () => {
      api.messages.set(GROUPE, [deHugo('Salut'), deMoi('Oups, mauvais groupe')]);
      await ouvrir();

      await fireEvent(await screen.findByLabelText(/^Toi.*Oups, mauvais groupe$/), 'longPress');
      expect(screen.getByText('Supprimer ce message ?')).toBeTruthy();
      await confirmer('Supprimer');

      await waitFor(() => {
        expect(screen.queryByText('Oups, mauvais groupe')).toBeNull();
      });
      expect(api.messagesSupprimes).toEqual([[GROUPE, MIEN]]);
      expect(screen.queryByText('Supprimer ce message ?')).toBeNull();
      expect(screen.getByText('Salut')).toBeTruthy();
    });

    it('« Annuler » garde le message, sans appel à l’API', async () => {
      api.messages.set(GROUPE, [deMoi('Je garde')]);
      await ouvrir();

      await fireEvent(await screen.findByLabelText(/Je garde$/), 'longPress');
      await fireEvent.press(screen.getByText('Annuler'));

      expect(screen.queryByText('Supprimer ce message ?')).toBeNull();
      expect(screen.getByText('Je garde')).toBeTruthy();
      expect(api.messagesSupprimes).toEqual([]);
    });

    it('ne propose pas de supprimer le message d’un autre membre', async () => {
      api.messages.set(GROUPE, [deHugo('Pas à toi')]);
      await ouvrir();

      await fireEvent(await screen.findByLabelText(/Pas à toi$/), 'longPress');

      expect(screen.queryByText('Supprimer ce message ?')).toBeNull();
    });

    it('signale un échec et garde le message', async () => {
      api.messages.set(GROUPE, [deMoi('Toujours là')]);
      await ouvrir();
      api.messagerieEnPanne = true;

      await fireEvent(await screen.findByLabelText(/Toujours là$/), 'longPress');
      await confirmer('Supprimer');

      expect(await screen.findByRole('alert')).toBeTruthy();
      expect(screen.getByText('Toujours là')).toBeTruthy();
    });

    it('retire en direct le message supprimé par un autre membre', async () => {
      api.messages.set(GROUPE, [deHugo('Message de Hugo')]);
      await ouvrir();
      await screen.findByText('Message de Hugo');
      await waitFor(() => {
        expect(mockServeur.socket.salons()).toEqual([GROUPE]);
      });

      await act(() => {
        mockServeur.socket.recevoir('message:supprime', {
          groupeId: GROUPE,
          messageId: deHugo('').id,
        });
      });

      await waitFor(() => {
        expect(screen.queryByText('Message de Hugo')).toBeNull();
      });
    });
  });

  describe('historique (T03.2)', () => {
    const TOTAL = MESSAGES_PAR_PAGE + 10;
    const debut = Date.parse('2027-04-01T08:00:00Z');
    const historique = Array.from({ length: TOTAL }, (_, i): Message => ({
      ...deHugo(`Message ${String(i)}`, new Date(debut + i * 60_000).toISOString()),
      id: `00000000-0000-4000-8000-${String(1000 + i).padStart(12, '0')}`,
    }));

    /** Contenus des messages affichés, dans l'ordre de l'écran (liste inversée : récents d'abord). */
    const affiches = () =>
      screen.queryAllByText(/^Message \d+$|^Tout dernier$/).map((t) => t.props.children as string);

    /** Haut de la conversation : « Messages précédents » charge la page plus ancienne. */
    const remonter = async () => {
      await fireEvent.press(await screen.findByText('Messages précédents'));
    };

    beforeEach(() => {
      api.messages.set(GROUPE, [...historique]);
    });

    const lecturesAnciens = () => api.appels().filter((a) => a.includes('/messages?avant='));
    /** Numéros des messages affichés : décroissants, puisque la liste inversée montre les récents d'abord. */
    const numeros = () => affiches().map((t) => Number(t.replace('Message ', '')));

    it('s’ouvre sur les derniers messages puis charge les plus anciens en remontant', async () => {
      await ouvrir();
      expect(await screen.findByText(`Message ${String(TOTAL - 1)}`)).toBeTruthy();
      expect(numeros()[0]).toBe(TOTAL - 1);
      expect(numeros()).toEqual([...numeros()].sort((x, y) => y - x));
      expect(lecturesAnciens()).toEqual([]);
      expect(screen.getByText('Messages précédents')).toBeTruthy();

      await remonter();

      // Page suivante : les messages qui précèdent le plus ancien affiché (le 11e).
      await waitFor(() => {
        expect(lecturesAnciens()).toEqual([
          `/groupes/${GROUPE}/messages?avant=${historique[10]?.id ?? ''}`,
        ]);
      });
      expect(numeros()[0]).toBe(TOTAL - 1);
      expect(numeros()).toEqual([...numeros()].sort((x, y) => y - x));

      // Tout est chargé : plus rien à demander.
      await waitFor(() => {
        expect(screen.queryByText('Messages précédents')).toBeNull();
      });
      expect(lecturesAnciens()).toHaveLength(1);
    });

    it('ajoute en bas les nouveaux messages après le chargement des anciens', async () => {
      await ouvrir();
      await screen.findByText(`Message ${String(TOTAL - 1)}`);
      await remonter();
      await waitFor(() => {
        expect(screen.queryByText('Messages précédents')).toBeNull();
      });
      await waitFor(() => {
        expect(mockServeur.socket.salons()).toEqual([GROUPE]);
      });

      await act(() => {
        mockServeur.socket.recevoir('message:nouveau', {
          ...deHugo('Tout dernier', new Date(debut + TOTAL * 60_000).toISOString()),
          id: '00000000-0000-4000-8000-0000000009ff',
        });
      });

      await waitFor(() => {
        expect(affiches()[0]).toBe('Tout dernier');
      });
      expect(affiches()[1]).toBe(`Message ${String(TOTAL - 1)}`);
    });

    it('propose de réessayer quand les anciens messages ne se chargent pas', async () => {
      const fetchApi = api.fetch;
      let enPanne = true;
      let lecturesReussies = 0;
      global.fetch = jest.fn<typeof fetch>((entree, init) => {
        const anciens = (entree as string).includes('avant=');
        // Erreur que le client ne relance pas seul (un échec réseau est d'abord réessayé).
        if (enPanne && anciens) {
          return Promise.resolve({
            status: 404,
            ok: false,
            json: () =>
              Promise.resolve({ erreur: { code: 'MESSAGE_INTROUVABLE', message: 'Introuvable.' } }),
          } as Response);
        }
        if (anciens) lecturesReussies += 1;
        return fetchApi(entree, init);
      });
      await ouvrir();
      await screen.findByText(`Message ${String(TOTAL - 1)}`);

      await remonter();

      expect(
        await screen.findByText('Les anciens messages n’ont pas pu être chargés.'),
      ).toBeTruthy();
      enPanne = false;
      await fireEvent.press(screen.getByText('Réessayer'));
      await waitFor(() => {
        expect(lecturesReussies).toBe(1);
      });
      expect(screen.queryByText('Messages précédents')).toBeNull();
    });
  });
});
