// Photo dans la messagerie (T03.5) : choix, contrôle (format, taille), envoi par la galerie, aperçu
// dans la conversation ; vraies routes, API, photothèque et réduction simulées.
import type { Message } from '@allonzy/shared';
import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import type { ImagePickerAsset, ImagePickerResult } from 'expo-image-picker';
import * as SecureStore from 'expo-secure-store';
import { fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';
import path from 'node:path';

import type * as Preparation from './galerie/preparation';
import type { PhotoReduite } from './photos/reduction';
import { instantComplet } from './dates';
import { type ApiSimulee, ID_MOI, simulerApi } from './test/apiSimulee';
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

let mockServeur: ServeurTempsReelSimule;
jest.mock('socket.io-client', () => ({
  io: (...args: Parameters<ServeurTempsReelSimule['fabrique']>) => mockServeur.fabrique(...args),
}));

// Photothèque simulée : chaque test choisit la sélection rendue (préfixe `mock` exigé par jest.mock).
let mockSelection: ImagePickerResult = { canceled: true, assets: null };
const mockOptions: unknown[] = [];
jest.mock('expo-image-picker', () => ({
  launchImageLibraryAsync: (options: unknown) => {
    mockOptions.push(options);
    return Promise.resolve(mockSelection);
  },
  UIImagePickerPreferredAssetRepresentationMode: { Compatible: 'compatible' },
}));

// Réduction (T07.10) et lecture simulées : photo réduite de 1 234 octets, miniature de 123.
let mockIllisible = false;
jest.mock('./photos/reduction', () => ({
  reduirePhoto: (uri: string): Promise<PhotoReduite> =>
    mockIllisible
      ? Promise.reject(new Error('décodage impossible'))
      : Promise.resolve({ photo: `${uri}.reduite.jpg`, miniature: `${uri}.miniature.jpg` }),
}));
jest.mock('./galerie/preparation', () => {
  const vrai = jest.requireActual<typeof Preparation>('./galerie/preparation');
  return {
    ...vrai,
    lireFichier: (uri: string) =>
      Promise.resolve({ size: uri.endsWith('.miniature.jpg') ? 123 : 1234 } as Blob),
  };
});

const routes = path.join(__dirname, 'app');
let api: ApiSimulee;

const image = (champs: Partial<ImagePickerAsset> = {}): ImagePickerAsset => ({
  uri: 'file:///plage.heic',
  width: 4000,
  height: 3000,
  type: 'image',
  fileName: 'plage.heic',
  mimeType: 'image/heic',
  fileSize: 2_800_000,
  ...champs,
});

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
  mockSelection = { canceled: true, assets: null };
  mockOptions.length = 0;
  mockIllisible = false;
});

async function ouvrir() {
  await renderRouter(routes, { initialUrl: `/groupes/${GROUPE}/messages` });
  await screen.findByText('Aucun message');
}

describe('photo dans la messagerie (T03.5)', () => {
  it('envoie une photo HEIC réduite en JPEG et l’affiche en aperçu', async () => {
    mockSelection = { canceled: false, assets: [image()] };
    await ouvrir();
    await fireEvent.press(screen.getByRole('button', { name: 'Photo' }));

    await waitFor(() => {
      expect(api.messages.get(GROUPE)?.[0]?.photo?.id).toBe('photo-1');
    });
    // Une seule photo par message, choisie dans la photothèque.
    expect(mockOptions[0]).toMatchObject({ allowsMultipleSelection: false });
    // Photo et miniature déposées en JPEG, puis validées dans la galerie.
    expect(api.depotsPhotos.map((d) => [d.type, d.taille])).toEqual([
      ['image/jpeg', 1234],
      ['image/jpeg', 123],
    ]);
    const photo = await screen.findByTestId('photo-message');
    await waitFor(() => {
      expect(screen.getByTestId('photo-message').props.source).toEqual({
        uri: 'https://stockage.test/lecture-1',
      });
    });
    expect(photo).toBeTruthy();
    expect(screen.getByLabelText(/^Toi, .* : Photo$/)).toBeTruthy();
  });

  it('affiche la photo envoyée par un autre membre', async () => {
    const message: Message = {
      id: '00000000-0000-4000-8000-0000000000c1',
      groupeId: GROUPE,
      contenu: 'Le temple',
      creeLe: new Date().toISOString(),
      auteur: { utilisateurId: HUGO, pseudo: 'hugo' },
      photo: {
        id: '00000000-0000-4000-8000-0000000000d1',
        url: 'https://stockage.test/temple',
        expireLe: '2030-01-01T00:00:00.000Z',
        miniature: {
          url: 'https://stockage.test/temple-min',
          expireLe: '2030-01-01T00:00:00.000Z',
        },
      },
    };
    api.messages.set(GROUPE, [message]);
    await renderRouter(routes, { initialUrl: `/groupes/${GROUPE}/messages` });

    expect(await screen.findByText('Le temple')).toBeTruthy();
    expect(screen.getByTestId('photo-message').props.source).toEqual({
      uri: 'https://stockage.test/temple',
    });

    // La toucher l'ouvre en entier, avec son auteur, le jour et l'heure.
    await fireEvent.press(screen.getByRole('button', { name: /^hugo, .* : Photo, Le temple$/ }));
    expect(await screen.findByText('Ajoutée par hugo')).toBeTruthy();
    // T07.8 : le cœur est réservé à la galerie.
    expect(screen.queryByRole('button', { name: 'Aimer la photo' })).toBeNull();
    expect(screen.getByText(instantComplet(message.creeLe))).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Fermer la photo' }));
    await waitFor(() => {
      expect(screen.queryByText('Ajoutée par hugo')).toBeNull();
    });
  });

  it('dit « Photo retirée » quand la photo d’un message vide a été effacée', async () => {
    api.messages.set(GROUPE, [
      {
        id: '00000000-0000-4000-8000-0000000000c2',
        groupeId: GROUPE,
        contenu: '',
        creeLe: new Date().toISOString(),
        auteur: { utilisateurId: HUGO, pseudo: 'hugo' },
      },
    ]);
    await renderRouter(routes, { initialUrl: `/groupes/${GROUPE}/messages` });
    expect(await screen.findByText('Photo retirée')).toBeTruthy();
  });

  it('refuse un format non autorisé avec un message clair, sans rien envoyer', async () => {
    mockSelection = {
      canceled: false,
      assets: [image({ uri: 'file:///doc.gif', fileName: 'doc.gif', mimeType: 'image/gif' })],
    };
    await ouvrir();
    await fireEvent.press(screen.getByRole('button', { name: 'Photo' }));

    expect(
      await screen.findByText('Photo refusée : format non accepté (JPG, PNG ou HEIC seulement).'),
    ).toBeTruthy();
    expect(api.depotsPhotos).toEqual([]);
    expect(api.messagesRecus).toEqual([]);
  });

  it('refuse une photo de plus de 10 Mo avec un message clair', async () => {
    mockSelection = { canceled: false, assets: [image({ fileSize: 11 * 1024 * 1024 })] };
    await ouvrir();
    await fireEvent.press(screen.getByRole('button', { name: 'Photo' }));

    expect(await screen.findByText('Photo refusée : photo de plus de 10 Mo.')).toBeTruthy();
    expect(api.depotsPhotos).toEqual([]);
  });

  it('photo illisible : refus définitif, « Retirer » l’enlève de la conversation', async () => {
    mockIllisible = true;
    mockSelection = { canceled: false, assets: [image()] };
    await ouvrir();
    await fireEvent.press(screen.getByRole('button', { name: 'Photo' }));

    expect(await screen.findByText('Non envoyé : photo illisible. ·')).toBeTruthy();
    await fireEvent.press(screen.getByText('Retirer'));
    await waitFor(() => {
      expect(screen.queryByTestId('photo-message')).toBeNull();
    });
    expect(api.messagesRecus).toEqual([]);
  });

  it('panne à l’envoi du message : « Réessayer » ne renvoie pas la photo', async () => {
    api.messagerieEnPanne = true;
    mockSelection = { canceled: false, assets: [image()] };
    await ouvrir();
    await fireEvent.press(screen.getByRole('button', { name: 'Photo' }));
    const reessayer = await screen.findByText('Réessayer');
    expect(api.depotsPhotos).toHaveLength(2);

    api.messagerieEnPanne = false;
    await fireEvent.press(reessayer);
    await waitFor(() => {
      expect(api.messages.get(GROUPE)?.[0]?.photo?.id).toBe('photo-1');
    });
    expect(api.depotsPhotos).toHaveLength(2);
  });
});
