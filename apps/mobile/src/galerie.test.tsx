// Galerie photo du groupe (T07.1), ouverte depuis l'onglet Plus : vraies routes, API et photothèque simulées.
import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import type { ImagePickerAsset, ImagePickerResult } from 'expo-image-picker';
import * as SecureStore from 'expo-secure-store';
import { act, fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';
import path from 'node:path';

import type * as Preparation from './galerie/preparation';
import { trierSelection } from './galerie/preparation';
import { oublierTriGalerie } from './galerie/tri';
import type { PhotoReduite } from './photos/reduction';
import { aujourdhui, jourLong } from './dates';
import { type ApiSimulee, ID_MOI, simulerApi } from './test/apiSimulee';
import { confirmer } from './test/gestes';
import { ServeurTempsReelSimule } from './test/serveurTempsReelSimule';

const SAM = '00000000-0000-4000-8000-00000000000a';
const GROUPE = '00000000-0000-4000-8000-0000000000b1';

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
jest.mock('expo-image-picker', () => ({
  launchImageLibraryAsync: () => Promise.resolve(mockSelection),
  UIImagePickerPreferredAssetRepresentationMode: { Compatible: 'compatible' },
}));

// Réduction (T07.10) et lecture du fichier simulées : la photo réduite pèse 1 234 octets, sa
// miniature 123.
const mockConversions: string[] = [];
let mockTaille = 1234;
jest.mock('./photos/reduction', () => ({
  reduirePhoto: (uri: string): Promise<PhotoReduite> => {
    mockConversions.push(uri);
    return Promise.resolve({ photo: `${uri}.reduite.jpg`, miniature: `${uri}.miniature.jpg` });
  },
}));
jest.mock('./galerie/preparation', () => {
  const vrai = jest.requireActual<typeof Preparation>('./galerie/preparation');
  return {
    ...vrai,
    lireFichier: (uri: string) =>
      Promise.resolve({ size: uri.endsWith('.miniature.jpg') ? 123 : mockTaille } as Blob),
  };
});

// Téléchargement natif simulé (T07.5) : chaque test règle l'issue et lit la requête reçue.
const mockTelechargements: { url: string; entetes: Record<string, string> }[] = [];
let mockIssueTelechargement: (progression: (fraction: number) => void) => Promise<void> = () =>
  Promise.resolve();
jest.mock('./galerie/telechargement', () => ({
  telechargerEtPartager: (
    requete: { url: string; entetes: Record<string, string> },
    progression: (fraction: number) => void,
  ) => {
    mockTelechargements.push(requete);
    return mockIssueTelechargement(progression);
  },
}));

const routes = path.join(__dirname, 'app');
let api: ApiSimulee;

function photo(nom: string, autres: Partial<ImagePickerAsset> = {}): ImagePickerAsset {
  return {
    uri: `file:///photos/${nom}`,
    width: 100,
    height: 100,
    type: 'image',
    fileName: nom,
    fileSize: 2_000_000,
    mimeType: nom.endsWith('.png')
      ? 'image/png'
      : nom.endsWith('.heic')
        ? 'image/heic'
        : 'image/jpeg',
    ...autres,
  };
}

beforeEach(async () => {
  oublierTriGalerie();
  api = simulerApi();
  global.fetch = api.fetch;
  mockConversions.length = 0;
  mockTaille = 1234;
  mockSelection = { canceled: true, assets: null };
  await SecureStore.setItemAsync('allonzy.jetonRafraichissement', 'rafraichissement-0');
  api.jetonsValides.add('rafraichissement-0');
  const membres = [
    { utilisateurId: SAM, pseudo: 'sam', role: 'ADMIN' as const },
    { utilisateurId: ID_MOI, pseudo: 'lea', role: 'MEMBRE' as const },
  ];
  api.membres.set('groupe-1', membres);
  api.membres.set(GROUPE, membres);
  mockServeur = new ServeurTempsReelSimule();
  mockServeur.accepter = (jeton) => api.accesValides.has(jeton);
  mockServeur.groupesAutorises.add(GROUPE);
});

describe('Galerie photo', () => {
  it('s’ouvre depuis l’onglet Plus, vide au départ', async () => {
    await renderRouter(routes, { initialUrl: '/groupes/groupe-1/plus' });
    await fireEvent.press(await screen.findByText('Galerie photo'));
    expect(await screen.findByText('Aucune photo')).toBeTruthy();
    expect(api.appels()).toContain('/groupes/groupe-1/photos?tri=date&ordre=desc');
  });

  it('refuse la galerie d’un groupe dont on n’est pas membre', async () => {
    await renderRouter(routes, { initialUrl: '/galerie/groupe-inconnu' });
    expect(await screen.findByText(/pas accès à ce groupe/)).toBeTruthy();
  });

  it('ajoute JPG, PNG et HEIC réduits en JPEG avec leur miniature, puis les affiche', async () => {
    mockSelection = {
      canceled: false,
      assets: [photo('plage.jpg'), photo('carte.png'), photo('temple.heic')],
    };
    await renderRouter(routes, { initialUrl: '/galerie/groupe-1' });
    await fireEvent.press(await screen.findByText('Ajouter des photos'));

    expect(await screen.findByText('3 photos ajoutées.')).toBeTruthy();
    expect(mockConversions).toEqual([
      'file:///photos/plage.jpg',
      'file:///photos/carte.png',
      'file:///photos/temple.heic',
    ]);
    // Tout part en JPEG : chaque photo réduite, puis sa miniature (T07.10).
    expect(api.depotsPhotos.map((d) => [d.type, d.taille])).toEqual([
      ['image/jpeg', 1234],
      ['image/jpeg', 123],
      ['image/jpeg', 1234],
      ['image/jpeg', 123],
      ['image/jpeg', 1234],
      ['image/jpeg', 123],
    ]);
    // Chaque photo est validée avec la clé de sa miniature.
    expect(api.ajoutsPhotos[0]).toEqual({
      cle: 'envois/groupe-1/envoi-0.jpg',
      cleMiniature: 'envois/groupe-1/envoi-1.jpg',
    });
    expect(api.ajoutsPhotos).toHaveLength(3);
    expect(await screen.findByLabelText(/^Photo 1 sur 3,/)).toBeTruthy();
  });

  it('refuse un format non autorisé et une photo de plus de 10 Mo, avec un message clair', async () => {
    mockSelection = {
      canceled: false,
      assets: [
        photo('anim.gif', { mimeType: 'image/gif' }),
        photo('enorme.jpg', { fileSize: 10 * 1024 * 1024 + 1 }),
        photo('ok.jpg'),
      ],
    };
    await renderRouter(routes, { initialUrl: '/galerie/groupe-1' });
    await fireEvent.press(await screen.findByText('Ajouter des photos'));

    expect(
      await screen.findByText('anim.gif : format non accepté (JPG, PNG ou HEIC seulement).'),
    ).toBeTruthy();
    expect(screen.getByText('enorme.jpg : photo de plus de 10 Mo.')).toBeTruthy();
    expect(await screen.findByText('1 photo ajoutée.')).toBeTruthy();
    expect(mockConversions).toEqual(['file:///photos/ok.jpg']);
  });

  it('refuse plus de 10 photos par envoi, sans rien envoyer', async () => {
    mockSelection = {
      canceled: false,
      assets: Array.from({ length: 11 }, (_, i) => photo(`p${String(i)}.jpg`)),
    };
    await renderRouter(routes, { initialUrl: '/galerie/groupe-1' });
    await fireEvent.press(await screen.findByText('Ajouter des photos'));
    expect(await screen.findByText('Choisis 10 photos au plus par envoi.')).toBeTruthy();
    expect(api.appels().some((c) => c.endsWith('/photos/envois'))).toBe(false);
  });

  it('refuse une photo encore trop lourde après réduction, sans rien envoyer', async () => {
    mockTaille = 10 * 1024 * 1024 + 1;
    mockSelection = { canceled: false, assets: [photo('lourde.jpg')] };
    await renderRouter(routes, { initialUrl: '/galerie/groupe-1' });
    await fireEvent.press(await screen.findByText('Ajouter des photos'));
    expect(await screen.findByText('lourde.jpg : photo de plus de 10 Mo.')).toBeTruthy();
    expect(api.appels().some((c) => c.endsWith('/photos/envois'))).toBe(false);
  });

  it('montre le refus de l’API pour un fichier non autorisé', async () => {
    api.refusAjoutPhoto = {
      statut: 400,
      code: 'PHOTO_INVALIDE',
      message: 'La photo doit être un JPEG ou un PNG de 10 Mo au plus.',
    };
    mockSelection = { canceled: false, assets: [photo('faux.jpg')] };
    await renderRouter(routes, { initialUrl: '/galerie/groupe-1' });
    await fireEvent.press(await screen.findByText('Ajouter des photos'));
    expect(
      await screen.findByText('faux.jpg : La photo doit être un JPEG ou un PNG de 10 Mo au plus.'),
    ).toBeTruthy();
    expect(await screen.findByText('Aucune photo')).toBeTruthy();
  });

  it('montre les photos ajoutées par un autre membre (temps réel)', async () => {
    await renderRouter(routes, { initialUrl: `/galerie/${GROUPE}` });
    expect(await screen.findByText('Aucune photo')).toBeTruthy();
    await waitFor(() => {
      expect(mockServeur.socket.salons()).toEqual([GROUPE]);
    });
    api.photosGalerie.set(GROUPE, [
      {
        id: 'photo-sam',
        creeLe: '2026-04-01T10:00:00.000Z',
        auteur: { utilisateurId: SAM, pseudo: 'sam' },
        url: 'https://stockage.test/lecture-sam',
        expireLe: '2030-01-01T00:00:00.000Z',
        miniature: {
          url: 'https://stockage.test/miniature-sam',
          expireLe: '2030-01-01T00:00:00.000Z',
        },
      },
    ]);
    await act(() => {
      mockServeur.socket.recevoir('galerie:modifiee', { groupeId: GROUPE });
    });
    expect(await screen.findByLabelText(/^Photo 1 sur 1,/)).toBeTruthy();
  });
});

describe('détail d’une photo (T07.2)', () => {
  it('affiche le pseudo de l’auteur, le jour et l’heure d’ajout, puis revient à la grille', async () => {
    const creeLe = new Date(2025, 3, 1, 10, 30).toISOString();
    api.photosGalerie.set(GROUPE, [
      {
        id: 'photo-moi',
        creeLe: new Date().toISOString(),
        auteur: { utilisateurId: ID_MOI, pseudo: 'lea' },
        url: 'https://stockage.test/lecture-moi',
        expireLe: '2030-01-01T00:00:00.000Z',
        miniature: {
          url: 'https://stockage.test/miniature-moi',
          expireLe: '2030-01-01T00:00:00.000Z',
        },
      },
      {
        id: 'photo-sam',
        creeLe,
        auteur: { utilisateurId: SAM, pseudo: 'sam' },
        url: 'https://stockage.test/lecture-sam',
        expireLe: '2030-01-01T00:00:00.000Z',
        miniature: {
          url: 'https://stockage.test/miniature-sam',
          expireLe: '2030-01-01T00:00:00.000Z',
        },
      },
    ]);
    await renderRouter(routes, { initialUrl: `/galerie/${GROUPE}` });

    // T07.10 : la grille montre les miniatures, le détail la photo complète.
    const vignette = await screen.findByLabelText(/^Photo 2 sur 2,/);
    expect((vignette.children[0] as { props: object }).props).toMatchObject({
      source: { uri: 'https://stockage.test/miniature-sam' },
    });
    await fireEvent.press(vignette);
    expect(await screen.findByText('Ajoutée par sam')).toBeTruthy();
    expect(screen.getByLabelText('Photo ajoutée par sam').props).toMatchObject({
      source: { uri: 'https://stockage.test/lecture-sam' },
    });
    expect(screen.getByText('1 avr. 2025 à 10:30')).toBeTruthy();
    expect(screen.getByLabelText('Photo ajoutée par sam')).toBeTruthy();

    await fireEvent.press(screen.getByRole('button', { name: 'Fermer la photo' }));
    await waitFor(() => {
      expect(screen.queryByText('Ajoutée par sam')).toBeNull();
    });

    // Ma propre photo : « toi », et la date du jour.
    await fireEvent.press(screen.getByLabelText(/^Photo 1 sur 2,/));
    expect(await screen.findByText('Ajoutée par toi')).toBeTruthy();
    expect(
      screen.getByText(new RegExp(`^${jourLong(aujourdhui())} à \\d\\d:\\d\\d$`)),
    ).toBeTruthy();
  });
});

describe('sélection de photos (T07.3)', () => {
  function photoDe(id: string, auteur = { utilisateurId: SAM, pseudo: 'sam' }) {
    return {
      id,
      creeLe: '2026-04-01T10:00:00.000Z',
      auteur,
      url: `https://stockage.test/${id}`,
      expireLe: '2030-01-01T00:00:00.000Z',
      miniature: {
        url: `https://stockage.test/miniature-${id}`,
        expireLe: '2030-01-01T00:00:00.000Z',
      },
    };
  }

  function cochee(libelle: string) {
    const etat = screen.getByLabelText(new RegExp(`^${libelle},`)).props.accessibilityState as
      { checked?: boolean } | undefined;
    return etat?.checked;
  }

  it('coche et décoche des photos, avec le compteur, puis quitte le mode', async () => {
    api.photosGalerie.set(GROUPE, [photoDe('a'), photoDe('b'), photoDe('c')]);
    await renderRouter(routes, { initialUrl: `/galerie/${GROUPE}` });

    await fireEvent.press(await screen.findByText('Sélectionner'));
    expect(screen.getByText('0 sélectionnée')).toBeTruthy();
    expect(cochee('Photo 1 sur 3')).toBe(false);

    await fireEvent.press(screen.getByLabelText(/^Photo 1 sur 3,/));
    expect(await screen.findByText('1 sélectionnée')).toBeTruthy();
    await fireEvent.press(screen.getByLabelText(/^Photo 3 sur 3,/));
    expect(await screen.findByText('2 sélectionnées')).toBeTruthy();
    expect([cochee('Photo 1 sur 3'), cochee('Photo 2 sur 3'), cochee('Photo 3 sur 3')]).toEqual([
      true,
      false,
      true,
    ]);
    // Aucune ne s'ouvre en grand.
    expect(screen.queryByText('Ajoutée par sam')).toBeNull();

    await fireEvent.press(screen.getByLabelText(/^Photo 1 sur 3,/));
    expect(await screen.findByText('1 sélectionnée')).toBeTruthy();

    await fireEvent.press(screen.getByText('Annuler'));
    expect(await screen.findByText('Sélectionner')).toBeTruthy();
    // Hors du mode sélection, la photo s'ouvre de nouveau en grand.
    await fireEvent.press(screen.getByLabelText(/^Photo 2 sur 3,/));
    expect(await screen.findByText('Ajoutée par sam')).toBeTruthy();
  });

  it('désélectionne tout sans quitter le mode', async () => {
    api.photosGalerie.set(GROUPE, [photoDe('a'), photoDe('b')]);
    await renderRouter(routes, { initialUrl: `/galerie/${GROUPE}` });
    await fireEvent.press(await screen.findByText('Sélectionner'));
    expect(screen.queryByText('Tout désélectionner')).toBeNull();
    await fireEvent.press(screen.getByLabelText(/^Photo 1 sur 2,/));
    await fireEvent.press(screen.getByLabelText(/^Photo 2 sur 2,/));

    await fireEvent.press(await screen.findByText('Tout désélectionner'));
    expect(await screen.findByText('0 sélectionnée')).toBeTruthy();
    expect(cochee('Photo 1 sur 2')).toBe(false);
    expect(screen.getByText('Annuler')).toBeTruthy();
  });

  it('entre en mode sélection par un appui long, la photo déjà cochée', async () => {
    api.photosGalerie.set(GROUPE, [photoDe('a'), photoDe('b')]);
    await renderRouter(routes, { initialUrl: `/galerie/${GROUPE}` });

    await fireEvent(await screen.findByLabelText(/^Photo 2 sur 2,/), 'longPress');
    expect(await screen.findByText('1 sélectionnée')).toBeTruthy();
    expect(cochee('Photo 2 sur 2')).toBe(true);
    expect(screen.queryByText('Ajoutée par sam')).toBeNull();
  });

  it('télécharge les photos cochées avec la progression, puis une seule photo (T07.5)', async () => {
    mockTelechargements.length = 0;
    let terminer: () => void = () => undefined;
    mockIssueTelechargement = (progression) =>
      new Promise<void>((resoudre) => {
        progression(0.4);
        terminer = resoudre;
      });
    api.photosGalerie.set(GROUPE, [photoDe('a'), photoDe('b'), photoDe('c')]);
    await renderRouter(routes, { initialUrl: `/galerie/${GROUPE}` });

    await fireEvent.press(await screen.findByText('Sélectionner'));
    // Rien de coché : rien à télécharger.
    expect(screen.getByRole('button', { name: 'Télécharger' })).toBeDisabled();
    await fireEvent.press(screen.getByLabelText(/^Photo 1 sur 3,/));
    await fireEvent.press(screen.getByLabelText(/^Photo 3 sur 3,/));
    await fireEvent.press(screen.getByText('Télécharger'));

    expect(await screen.findByText('Téléchargement… 40 %')).toBeTruthy();
    expect(mockTelechargements).toHaveLength(1);
    const [requete] = mockTelechargements;
    expect(requete?.url).toBe(
      `http://api.test/api/v1/groupes/${GROUPE}/photos/telechargement?ids=a%2Cc`,
    );
    expect(requete?.entetes.Authorization).toMatch(/^Bearer .+/);

    await act(() => {
      terminer();
    });
    await waitFor(() => {
      expect(screen.queryByText(/Téléchargement…/)).toBeNull();
    });

    mockIssueTelechargement = () => Promise.resolve();
    await fireEvent.press(screen.getByLabelText(/^Photo 3 sur 3,/));
    expect(await screen.findByText('1 sélectionnée')).toBeTruthy();
    await fireEvent.press(screen.getByText('Télécharger'));
    await waitFor(() => {
      expect(mockTelechargements).toHaveLength(2);
    });
    expect(mockTelechargements[1]?.url).toMatch(/\/photos\/telechargement\?ids=a$/);
  });

  it('affiche l’erreur d’un téléchargement échoué (T07.5)', async () => {
    mockIssueTelechargement = () =>
      Promise.reject(new Error('Le téléchargement a échoué. Vérifie ta connexion et réessaie.'));
    api.photosGalerie.set(GROUPE, [photoDe('a')]);
    await renderRouter(routes, { initialUrl: `/galerie/${GROUPE}` });

    await fireEvent(await screen.findByLabelText(/^Photo 1 sur 1,/), 'longPress');
    await fireEvent.press(await screen.findByText('Télécharger'));
    expect(
      await screen.findByText('Le téléchargement a échoué. Vérifie ta connexion et réessaie.'),
    ).toBeTruthy();
    expect(screen.queryByText(/Téléchargement…/)).toBeNull();
  });

  it('ne compte plus une photo cochée qui a disparu de la galerie', async () => {
    api.photosGalerie.set(GROUPE, [photoDe('a'), photoDe('b')]);
    await renderRouter(routes, { initialUrl: `/galerie/${GROUPE}` });
    await fireEvent.press(await screen.findByText('Sélectionner'));
    await waitFor(() => {
      expect(mockServeur.socket.salons()).toEqual([GROUPE]);
    });
    await fireEvent.press(screen.getByLabelText(/^Photo 1 sur 2,/));
    await fireEvent.press(screen.getByLabelText(/^Photo 2 sur 2,/));
    expect(await screen.findByText('2 sélectionnées')).toBeTruthy();

    api.photosGalerie.set(GROUPE, [photoDe('b')]);
    await act(() => {
      mockServeur.socket.recevoir('galerie:modifiee', { groupeId: GROUPE });
    });
    expect(await screen.findByText('1 sélectionnée')).toBeTruthy();
  });

  const MOI = { utilisateurId: ID_MOI, pseudo: 'lea' };

  it('supprime ses photos cochées après confirmation, pour tout le groupe (T07.6)', async () => {
    api.photosGalerie.set(GROUPE, [photoDe('a', MOI), photoDe('b'), photoDe('c', MOI)]);
    await renderRouter(routes, { initialUrl: `/galerie/${GROUPE}` });

    await fireEvent.press(await screen.findByText('Sélectionner'));
    // Rien de coché : rien à supprimer.
    expect(screen.getByRole('button', { name: 'Supprimer' })).toBeDisabled();
    await fireEvent.press(screen.getByLabelText(/^Photo 1 sur 3,/));
    await fireEvent.press(screen.getByLabelText(/^Photo 3 sur 3,/));
    await fireEvent.press(await screen.findByText('Supprimer'));
    expect(screen.getByText('Supprimer ces 2 photos ?')).toBeTruthy();

    // Annuler la confirmation : rien n'est envoyé, la sélection reste.
    await fireEvent.press(screen.getAllByText('Annuler')[1] ?? screen.getByText('Annuler'));
    expect(api.suppressionsPhotos).toHaveLength(0);
    expect(screen.getByText('2 sélectionnées')).toBeTruthy();

    await fireEvent.press(screen.getByText('Supprimer'));
    await confirmer('Supprimer');
    await waitFor(() => {
      expect(screen.getAllByLabelText(/^Photo \d sur 1,/)).toHaveLength(1);
    });
    expect(api.suppressionsPhotos).toEqual([[GROUPE, ['a', 'c']]]);
    // La suppression faite, le mode sélection est quitté.
    expect(screen.getByText('Sélectionner')).toBeTruthy();
  });

  it('ne propose pas à un membre de supprimer la photo d’un autre (T07.6)', async () => {
    api.photosGalerie.set(GROUPE, [photoDe('a', MOI), photoDe('b')]);
    await renderRouter(routes, { initialUrl: `/galerie/${GROUPE}` });

    await fireEvent(await screen.findByLabelText(/^Photo 2 sur 2,/), 'longPress');
    expect(await screen.findByText('Tu ne peux supprimer que tes photos.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Supprimer' })).toBeDisabled();
    await fireEvent.press(screen.getByLabelText(/^Photo 2 sur 2,/));
    await fireEvent.press(screen.getByLabelText(/^Photo 1 sur 2,/));
    expect(screen.getByRole('button', { name: 'Supprimer' })).toBeEnabled();
  });

  it('laisse l’administrateur supprimer les photos des autres (T07.6)', async () => {
    const membres = [
      { utilisateurId: ID_MOI, pseudo: 'lea', role: 'ADMIN' as const },
      { utilisateurId: SAM, pseudo: 'sam', role: 'MEMBRE' as const },
    ];
    api.membres.set(GROUPE, membres);
    api.photosGalerie.set(GROUPE, [photoDe('b')]);
    await renderRouter(routes, { initialUrl: `/galerie/${GROUPE}` });

    await fireEvent(await screen.findByLabelText(/^Photo 1 sur 1,/), 'longPress');
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Supprimer' })).toBeEnabled();
    });
    await fireEvent.press(screen.getByText('Supprimer'));
    expect(screen.getByText('Supprimer cette photo ?')).toBeTruthy();
    await confirmer('Supprimer');
    expect(await screen.findByText('Aucune photo')).toBeTruthy();
    expect(api.suppressionsPhotos).toEqual([[GROUPE, ['b']]]);
  });

  it('affiche le refus du serveur et garde les photos (T07.6)', async () => {
    api.refusSuppressionPhotos = {
      statut: 403,
      code: 'SUPPRESSION_REFUSEE',
      message: 'Tu ne peux supprimer que tes photos.',
    };
    api.photosGalerie.set(GROUPE, [photoDe('a', MOI)]);
    await renderRouter(routes, { initialUrl: `/galerie/${GROUPE}` });

    await fireEvent(await screen.findByLabelText(/^Photo 1 sur 1,/), 'longPress');
    await fireEvent.press(await screen.findByText('Supprimer'));
    await confirmer('Supprimer');
    expect(await screen.findByText('Tu ne peux supprimer que tes photos.')).toBeTruthy();
    expect(screen.getByText('1 sélectionnée')).toBeTruthy();
    expect(screen.getByLabelText(/^Photo 1 sur 1,/)).toBeTruthy();
  });
});

describe('trierSelection', () => {
  it('reconnaît le format par l’extension quand le type manque', () => {
    const tri = trierSelection([
      photo('a.HEIC', { mimeType: undefined }),
      photo('b.webp', { mimeType: undefined }),
      photo('c', { mimeType: undefined, fileName: null, uri: 'file:///x/c.png' }),
      photo('video.mp4', { type: 'video', mimeType: 'video/mp4' }),
    ]);
    expect(tri.acceptees.map((a) => a.nom)).toEqual(['a.HEIC', 'Photo 3']);
    expect(tri.refus.map((r) => r.nom)).toEqual(['b.webp', 'video.mp4']);
  });
});

describe('tri des photos (T07.7)', () => {
  function photoDe(id: string, pseudo: string) {
    return {
      id,
      creeLe: '2026-04-01T10:00:00.000Z',
      auteur: { utilisateurId: pseudo === 'lea' ? ID_MOI : SAM, pseudo },
      url: `https://stockage.test/${id}`,
      expireLe: '2030-01-01T00:00:00.000Z',
      miniature: {
        url: `https://stockage.test/miniature-${id}`,
        expireLe: '2030-01-01T00:00:00.000Z',
      },
    };
  }

  /** Identifiants des photos de la grille, dans l'ordre affiché. */
  function ordreAffiche(): string[] {
    return [1, 2, 3].map((rang) => {
      const vignette = screen.getByLabelText(new RegExp(`^Photo ${String(rang)} sur 3,`));
      const { source } = (vignette.children[0] as { props: object }).props as {
        source: { uri: string };
      };
      return source.uri.replace('https://stockage.test/miniature-', '');
    });
  }

  beforeEach(() => {
    // De la plus récente à la plus ancienne.
    api.photosGalerie.set(GROUPE, [photoDe('x', 'lea'), photoDe('y', 'sam'), photoDe('z', 'lea')]);
  });

  it('trie par date d’ajout, la plus récente d’abord, ou par auteur, de A à Z', async () => {
    await renderRouter(routes, { initialUrl: `/galerie/${GROUPE}` });
    await screen.findByLabelText(/^Photo 1 sur 3,/);
    expect(ordreAffiche()).toEqual(['x', 'y', 'z']);
    expect(screen.getByRole('tab', { name: 'Par date', selected: true })).toBeTruthy();

    await fireEvent.press(screen.getByRole('tab', { name: 'Par auteur' }));
    await waitFor(() => {
      expect(ordreAffiche()).toEqual(['x', 'z', 'y']);
    });
    expect(api.appels()).toContain(`/groupes/${GROUPE}/photos?tri=auteur&ordre=asc`);

    await fireEvent.press(screen.getByRole('tab', { name: 'Par date' }));
    await waitFor(() => {
      expect(ordreAffiche()).toEqual(['x', 'y', 'z']);
    });
  });

  it('inverse l’ordre, puis reprend l’ordre naturel en changeant de critère', async () => {
    await renderRouter(routes, { initialUrl: `/galerie/${GROUPE}` });
    await screen.findByLabelText(/^Photo 1 sur 3,/);
    await fireEvent.press(screen.getByRole('button', { name: /^Plus récentes d’abord/ }));
    await waitFor(() => {
      expect(ordreAffiche()).toEqual(['z', 'y', 'x']);
    });
    expect(screen.getByRole('button', { name: /^Plus anciennes d’abord/ })).toBeTruthy();

    await fireEvent.press(screen.getByRole('tab', { name: 'Par auteur' }));
    expect(await screen.findByRole('button', { name: /^Auteurs de A à Z/ })).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: /^Auteurs de A à Z/ }));
    expect(await screen.findByRole('button', { name: /^Auteurs de Z à A/ })).toBeTruthy();
    await waitFor(() => {
      expect(api.appels()).toContain(`/groupes/${GROUPE}/photos?tri=auteur&ordre=desc`);
    });
  });

  it('remet les nouvelles photos à zéro à l’ouverture', async () => {
    api.membres.set(GROUPE, [{ utilisateurId: ID_MOI, pseudo: 'lea', role: 'ADMIN' }]);
    await renderRouter(routes, { initialUrl: `/galerie/${GROUPE}` });
    await screen.findByLabelText(/^Photo 1 sur 3,/);
    await waitFor(() => {
      expect(api.vusRecus).toEqual([[GROUPE, 'photos']]);
    });
  });

  it('garde le tri choisi pendant la session, galerie rouverte', async () => {
    const premier = await renderRouter(routes, { initialUrl: `/galerie/${GROUPE}` });
    await screen.findByLabelText(/^Photo 1 sur 3,/);
    await fireEvent.press(screen.getByRole('tab', { name: 'Par auteur' }));
    await waitFor(() => {
      expect(ordreAffiche()).toEqual(['x', 'z', 'y']);
    });
    await premier.unmount();

    // Galerie rouverte : le tri par auteur est toujours là.
    await renderRouter(routes, { initialUrl: `/galerie/${GROUPE}` });
    await screen.findByLabelText(/^Photo 1 sur 3,/);
    expect(screen.getByRole('tab', { name: 'Par auteur', selected: true })).toBeTruthy();
    expect(ordreAffiche()).toEqual(['x', 'z', 'y']);
  });
});

describe('photos aimées (T07.8)', () => {
  function photoDe(id: string) {
    return {
      id,
      creeLe: '2026-04-01T10:00:00.000Z',
      auteur: { utilisateurId: SAM, pseudo: 'sam' },
      url: `https://stockage.test/${id}`,
      expireLe: '2030-01-01T00:00:00.000Z',
      miniature: {
        url: `https://stockage.test/miniature-${id}`,
        expireLe: '2030-01-01T00:00:00.000Z',
      },
    };
  }
  const coeur = (name: string) => screen.getByRole('button', { name });
  const fermer = () => fireEvent.press(coeur('Fermer la photo'));
  /** Photos de la rangée « Coups de cœur », dans l'ordre affiché. */
  const rangee = () =>
    screen
      .queryAllByLabelText(/^Coup de cœur \d+ sur/)
      .map((v) => /miniature-(\w+)/.exec(JSON.stringify(v.toJSON()))?.[1]);

  beforeEach(() => {
    api.photosGalerie.set(GROUPE, [photoDe('a'), photoDe('b'), photoDe('c')]);
  });

  it('range les photos aimées en haut, la dernière en premier, sans bouger la grille', async () => {
    await renderRouter(routes, { initialUrl: `/galerie/${GROUPE}` });
    await fireEvent.press(await screen.findByLabelText(/^Photo 1 sur 3,/));
    expect(screen.queryByText('Coups de cœur')).toBeNull();
    await fireEvent.press(coeur('Aimer la photo'));
    expect(await screen.findByRole('button', { name: 'Ne plus aimer la photo' })).toBeTruthy();
    await fermer();

    await fireEvent.press(screen.getByLabelText(/^Photo 3 sur 3,/));
    await fireEvent.press(coeur('Aimer la photo'));
    expect(await screen.findByRole('button', { name: 'Ne plus aimer la photo' })).toBeTruthy();
    await waitFor(() => {
      expect(api.photosAimees.get(GROUPE)).toEqual(['c', 'a']);
    });
    await fermer();
    expect(screen.getByText('Coups de cœur')).toBeTruthy();
    expect(rangee()).toEqual(['c', 'a']);
    expect(screen.getByLabelText(/^Photo 1 sur 3,.*, aimée$/)).toBeTruthy();
    expect(screen.queryByLabelText(/^Photo 2 sur 3,.*, aimée$/)).toBeNull();
    expect(screen.getByLabelText(/^Photo 3 sur 3,.*, aimée$/)).toBeTruthy();

    // Retirée depuis la rangée : la photo reste ouverte, puis n'est plus que dans la grille.
    await fireEvent.press(screen.getByLabelText(/^Coup de cœur 1 sur 2,/));
    await fireEvent.press(coeur('Ne plus aimer la photo'));
    expect(await screen.findByRole('button', { name: 'Aimer la photo' })).toBeTruthy();
    await waitFor(() => {
      expect(api.photosAimees.get(GROUPE)).toEqual(['a']);
    });
    await fermer();
    expect(rangee()).toEqual(['a']);
  });

  it('revient en arrière et le dit quand l’envoi échoue', async () => {
    await renderRouter(routes, { initialUrl: `/galerie/${GROUPE}` });
    await fireEvent.press(await screen.findByLabelText(/^Photo 2 sur 3,/));
    // La relecture échoue aussi : seul le retour en arrière remet le bon état.
    api.aimeEnPanne = 'relecture';
    await fireEvent.press(coeur('Aimer la photo'));
    expect(await screen.findByText('Une erreur est survenue.')).toBeTruthy();
    expect(coeur('Aimer la photo')).toBeTruthy();
    await fermer();
    expect(screen.queryByText('Coups de cœur')).toBeNull();
  });

  it('garde l’état du serveur quand des appuis rapprochés échouent, même photo fermée', async () => {
    await renderRouter(routes, { initialUrl: `/galerie/${GROUPE}` });
    await fireEvent.press(await screen.findByLabelText(/^Photo 1 sur 3,/));
    api.aimeEnPanne = 'relecture';
    // Réponses retenues : les appuis se chevauchent.
    const vraiFetch = api.fetch.getMockImplementation();
    const retenues: (() => void)[] = [];
    api.fetch.mockImplementation(async (...args) => {
      if ((args[0] as string).endsWith('/aime')) {
        await new Promise<void>((resoudre) => retenues.push(resoudre));
      }
      if (!vraiFetch) throw new Error('API simulée absente.');
      return vraiFetch(...args);
    });
    const repondre = async (rang: number) => {
      await waitFor(() => {
        expect(retenues).toHaveLength(rang);
      });
      await act(() => {
        retenues[rang - 1]?.();
      });
    };

    await fireEvent.press(coeur('Aimer la photo'));
    await fireEvent.press(await screen.findByRole('button', { name: 'Ne plus aimer la photo' }));
    expect(await screen.findByRole('button', { name: 'Aimer la photo' })).toBeTruthy();
    await fermer();
    // Une autre photo, aimée pendant que la première attend.
    await fireEvent.press(screen.getByLabelText(/^Photo 2 sur 3,/));
    await fireEvent.press(coeur('Aimer la photo'));
    expect(await screen.findByRole('button', { name: 'Ne plus aimer la photo' })).toBeTruthy();
    await fermer();
    expect(rangee()).toEqual(['b']);

    await repondre(1);
    await repondre(2);
    await repondre(3);
    expect(await screen.findByText('Une erreur est survenue.')).toBeTruthy();
    await waitFor(() => {
      expect(rangee()).toEqual([]);
    });
  });

  it('coche une photo aimée aux deux endroits et ne la compte qu’une fois', async () => {
    api.photosAimees.set(GROUPE, ['b']);
    await renderRouter(routes, { initialUrl: `/galerie/${GROUPE}` });
    await fireEvent(await screen.findByLabelText(/^Coup de cœur 1 sur 1,/), 'longPress');
    expect(await screen.findByText('1 sélectionnée')).toBeTruthy();
    for (const libelle of [/^Coup de cœur 1 sur 1,/, /^Photo 2 sur 3,/]) {
      expect(screen.getByLabelText(libelle).props.accessibilityState).toMatchObject({
        checked: true,
      });
    }
  });
});
