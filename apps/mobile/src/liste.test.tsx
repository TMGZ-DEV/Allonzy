// Liste commune du groupe (T06.3), ajout (T06.1), retrait (T06.2) et coche (T06.5) d'éléments, ouverte depuis l'onglet Plus : vraies routes, API simulée.
import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import * as SecureStore from 'expo-secure-store';
import { act, fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';
import path from 'node:path';

import { type ApiSimulee, ID_MOI, simulerApi } from './test/apiSimulee';
import { ServeurTempsReelSimule } from './test/serveurTempsReelSimule';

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

// Serveur temps réel simulé à la place de Socket.IO (préfixe `mock` exigé par jest.mock).
let mockServeur: ServeurTempsReelSimule;
jest.mock('socket.io-client', () => ({
  io: (...args: Parameters<ServeurTempsReelSimule['fabrique']>) => mockServeur.fabrique(...args),
}));

/** Groupe à identifiant valide, pour les événements temps réel (validés par le client). */
const GROUPE = '00000000-0000-4000-8000-0000000000b1';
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
  mockServeur = new ServeurTempsReelSimule();
  mockServeur.accepter = (jeton) => api.accesValides.has(jeton);
  mockServeur.groupesAutorises.add(GROUPE);
});

/** État annoncé par une ligne à cocher. */
function cochee(ligne: { props: { accessibilityState?: { checked?: boolean } } }) {
  return ligne.props.accessibilityState?.checked;
}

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

  it('ajoute un élément, affiché aussitôt, et vide le champ', async () => {
    api.elementsListe.set('groupe-1', [
      {
        id: 'element-0',
        libelle: 'Adaptateur',
        creeLe: '2026-04-01T08:30:00.000Z',
        fait: false,
        faitPar: null,
      },
    ]);
    await renderRouter(routes, { initialUrl: '/liste/groupe-1' });
    expect(await screen.findByText('Adaptateur')).toBeTruthy();
    const champ = screen.getByLabelText('Nouvel élément');
    await fireEvent.changeText(champ, '  Crème solaire ');
    await fireEvent.press(screen.getByText('Ajouter'));
    expect(await screen.findByText('Crème solaire')).toBeTruthy();
    expect(screen.getByText('Adaptateur')).toBeTruthy();
    expect(screen.getByLabelText('Nouvel élément').props.value).toBe('');
    const envoi = api.appels().filter((c) => c.endsWith('/groupes/groupe-1/liste/elements'));
    expect(envoi).toHaveLength(1);
  });

  it('exige un libellé, sans appel à l’API', async () => {
    await renderRouter(routes, { initialUrl: '/liste/groupe-1' });
    await screen.findByText('Liste vide');
    await fireEvent.changeText(screen.getByLabelText('Nouvel élément'), '   ');
    await fireEvent.press(screen.getByText('Ajouter'));
    expect(await screen.findByText('Écris l’élément à ajouter')).toBeTruthy();
    expect(api.appels().some((c) => c.endsWith('/liste/elements'))).toBe(false);
  });

  it('affiche le refus de l’API et garde la saisie', async () => {
    api.refusAjoutElement = {
      statut: 409,
      code: 'LISTE_PLEINE',
      message: 'La liste compte déjà 300 éléments.',
    };
    await renderRouter(routes, { initialUrl: '/liste/groupe-1' });
    await screen.findByText('Liste vide');
    await fireEvent.changeText(screen.getByLabelText('Nouvel élément'), 'Pain');
    await fireEvent.press(screen.getByText('Ajouter'));
    expect(await screen.findByText('La liste compte déjà 300 éléments.')).toBeTruthy();
    expect(screen.getByLabelText('Nouvel élément').props.value).toBe('Pain');
  });

  it('retire un élément, qui disparaît aussitôt', async () => {
    api.elementsListe.set('groupe-1', [
      {
        id: 'element-1',
        libelle: 'Pain',
        creeLe: '2026-04-01T08:00:00.000Z',
        fait: false,
        faitPar: null,
      },
      {
        id: 'element-2',
        libelle: 'Lait',
        creeLe: '2026-04-01T08:30:00.000Z',
        fait: false,
        faitPar: null,
      },
    ]);
    await renderRouter(routes, { initialUrl: '/liste/groupe-1' });
    await fireEvent.press(await screen.findByLabelText('Retirer Pain'));
    await waitFor(() => {
      expect(screen.queryByText('Pain')).toBeNull();
    });
    expect(screen.getByText('Lait')).toBeTruthy();
    expect(api.appels().filter((c) => c.endsWith('/liste/elements/element-1'))).toHaveLength(1);
  });

  it('considère comme retiré un élément déjà retiré par un autre membre', async () => {
    api.elementsListe.set('groupe-1', [
      {
        id: 'element-1',
        libelle: 'Pain',
        creeLe: '2026-04-01T08:00:00.000Z',
        fait: false,
        faitPar: null,
      },
    ]);
    await renderRouter(routes, { initialUrl: '/liste/groupe-1' });
    await screen.findByText('Pain');
    api.elementsListe.set('groupe-1', []);
    await fireEvent.press(screen.getByLabelText('Retirer Pain'));
    expect(await screen.findByText('Liste vide')).toBeTruthy();
    expect(screen.queryByText(/n’est plus dans la liste/)).toBeNull();
  });

  it('affiche le refus de l’API et garde l’élément', async () => {
    api.elementsListe.set('groupe-1', [
      {
        id: 'element-1',
        libelle: 'Pain',
        creeLe: '2026-04-01T08:00:00.000Z',
        fait: false,
        faitPar: null,
      },
    ]);
    api.refusRetraitElement = {
      statut: 403,
      code: 'ACCES_REFUSE',
      message: 'Tu n’as pas accès à ce groupe.',
    };
    await renderRouter(routes, { initialUrl: '/liste/groupe-1' });
    await fireEvent.press(await screen.findByLabelText('Retirer Pain'));
    expect(await screen.findByText('Tu n’as pas accès à ce groupe.')).toBeTruthy();
    expect(screen.getByText('Pain')).toBeTruthy();
  });

  it('voit disparaître en direct l’élément retiré par un autre membre', async () => {
    api.membres.set(GROUPE, [{ utilisateurId: ID_MOI, pseudo: 'lea', role: 'ADMIN' }]);
    api.elementsListe.set(GROUPE, [
      {
        id: 'element-1',
        libelle: 'Pain',
        creeLe: '2026-04-01T08:00:00.000Z',
        fait: false,
        faitPar: null,
      },
    ]);
    await renderRouter(routes, { initialUrl: `/liste/${GROUPE}` });
    await screen.findByText('Pain');
    await waitFor(() => {
      expect(mockServeur.socket.salons()).toEqual([GROUPE]);
    });
    api.elementsListe.set(GROUPE, []);
    await act(() => {
      mockServeur.socket.recevoir('liste:modifiee', { groupeId: GROUPE });
    });
    expect(await screen.findByText('Liste vide')).toBeTruthy();
  });

  it('reçoit en direct l’élément ajouté par un autre membre', async () => {
    api.membres.set(GROUPE, [{ utilisateurId: ID_MOI, pseudo: 'lea', role: 'ADMIN' }]);
    await renderRouter(routes, { initialUrl: `/liste/${GROUPE}` });
    await screen.findByText('Liste vide');
    await waitFor(() => {
      expect(mockServeur.socket.salons()).toEqual([GROUPE]);
    });
    api.elementsListe.set(GROUPE, [
      {
        id: 'element-9',
        libelle: 'Billets de train',
        creeLe: '2026-04-01T09:00:00.000Z',
        fait: false,
        faitPar: null,
      },
    ]);
    await act(() => {
      mockServeur.socket.recevoir('liste:modifiee', { groupeId: GROUPE });
    });
    expect(await screen.findByText('Billets de train')).toBeTruthy();
  });

  it('coche un élément à mon nom, qui passe en bas, puis le décoche', async () => {
    api.elementsListe.set('groupe-1', [
      {
        id: 'element-1',
        libelle: 'Pain',
        creeLe: '2026-04-01T08:00:00.000Z',
        fait: false,
        faitPar: null,
      },
      {
        id: 'element-2',
        libelle: 'Lait',
        creeLe: '2026-04-01T08:30:00.000Z',
        fait: false,
        faitPar: null,
      },
    ]);
    await renderRouter(routes, { initialUrl: '/liste/groupe-1' });
    const pain = await screen.findByRole('checkbox', { name: /Pain/ });
    expect(cochee(pain)).toBe(false);
    await fireEvent.press(pain);
    expect(await screen.findByText('Coché par lea')).toBeTruthy();
    expect(cochee(screen.getByRole('checkbox', { name: /Pain/ }))).toBe(true);
    expect(screen.getAllByRole('checkbox').map(cochee)).toEqual([false, true]);
    expect(screen.getAllByText(/^(Pain|Lait)$/).map((t) => t.props.children as string)).toEqual([
      'Lait',
      'Pain',
    ]);

    await fireEvent.press(screen.getByRole('checkbox', { name: /Pain/ }));
    await waitFor(() => {
      expect(screen.queryByText('Coché par lea')).toBeNull();
    });
    expect(screen.getAllByText(/^(Pain|Lait)$/).map((t) => t.props.children as string)).toEqual([
      'Pain',
      'Lait',
    ]);
    expect(api.appels().filter((c) => c.endsWith('/liste/elements/element-1'))).toHaveLength(2);
  });

  it('montre qui a coché un élément, en bas de la liste', async () => {
    api.elementsListe.set('groupe-1', [
      {
        id: 'element-1',
        libelle: 'Pain',
        creeLe: '2026-04-01T08:00:00.000Z',
        fait: true,
        faitPar: { utilisateurId: SAM, pseudo: 'sam' },
      },
      {
        id: 'element-2',
        libelle: 'Lait',
        creeLe: '2026-04-01T08:30:00.000Z',
        fait: false,
        faitPar: null,
      },
    ]);
    await renderRouter(routes, { initialUrl: '/liste/groupe-1' });
    expect(await screen.findByText('Coché par sam')).toBeTruthy();
    expect(screen.getAllByText(/^(Pain|Lait)$/).map((t) => t.props.children as string)).toEqual([
      'Lait',
      'Pain',
    ]);
  });

  it('affiche le refus de l’API et laisse l’élément tel quel', async () => {
    api.elementsListe.set('groupe-1', [
      {
        id: 'element-1',
        libelle: 'Pain',
        creeLe: '2026-04-01T08:00:00.000Z',
        fait: false,
        faitPar: null,
      },
    ]);
    api.refusCocheElement = {
      statut: 403,
      code: 'ACCES_REFUSE',
      message: 'Tu n’as pas accès à ce groupe.',
    };
    await renderRouter(routes, { initialUrl: '/liste/groupe-1' });
    await fireEvent.press(await screen.findByRole('checkbox', { name: /Pain/ }));
    expect(await screen.findByText('Tu n’as pas accès à ce groupe.')).toBeTruthy();
    expect(cochee(screen.getByRole('checkbox', { name: /Pain/ }))).toBe(false);
  });
});
