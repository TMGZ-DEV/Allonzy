// Onglet Plus du groupe : liste des membres (T02.4) et retrait d'un membre (T02.3), départ du groupe (T02.6) et transfert du rôle
// d'administrateur (T02.7) : vraies routes, API simulée.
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

  describe('retrait d’un membre (T02.3)', () => {
    it('l’administrateur retire un membre après confirmation', async () => {
      api.membres.set('groupe-1', [
        { utilisateurId: ID_MOI, pseudo: 'moi', role: 'ADMIN' },
        { utilisateurId: 'u-sam', pseudo: 'sam', role: 'MEMBRE' },
      ]);
      await renderRouter(routes, { initialUrl: '/groupes/groupe-1/plus' });
      expect(await screen.findByText('sam')).toBeTruthy();
      // Une seule action : l'administrateur ne peut pas se retirer lui-même.
      expect(screen.getAllByText('Retirer')).toHaveLength(1);

      await fireEvent.press(screen.getByText('Retirer'));
      expect(screen.getByText('Retirer sam du groupe ?')).toBeTruthy();
      await fireEvent.press(screen.getByText('Annuler'));
      expect(screen.queryByText('Retirer sam du groupe ?')).toBeNull();
      expect(api.membresRetires).toEqual([]);

      await fireEvent.press(screen.getByText('Retirer'));
      await fireEvent.press(screen.getByText('Oui, retirer'));

      expect(await screen.findByText('moi')).toBeTruthy();
      await waitFor(() => {
        expect(screen.queryByText('sam')).toBeNull();
      });
      expect(api.membresRetires).toEqual([['groupe-1', 'u-sam']]);
      expect(screen.queryByText('Retirer sam du groupe ?')).toBeNull();
    });

    it('un simple membre ne voit pas l’action', async () => {
      api.membres.set('groupe-1', [
        { utilisateurId: 'u-lea', pseudo: 'lea', role: 'ADMIN' },
        { utilisateurId: ID_MOI, pseudo: 'moi', role: 'MEMBRE' },
        { utilisateurId: 'u-sam', pseudo: 'sam', role: 'MEMBRE' },
      ]);
      await renderRouter(routes, { initialUrl: '/groupes/groupe-1/plus' });
      expect(await screen.findByText('sam')).toBeTruthy();
      expect(screen.queryByText('Retirer')).toBeNull();
    });

    it('affiche le refus de l’API', async () => {
      api.membres.set('groupe-1', [
        { utilisateurId: ID_MOI, pseudo: 'moi', role: 'ADMIN' },
        { utilisateurId: 'u-sam', pseudo: 'sam', role: 'MEMBRE' },
      ]);
      // Rôle perdu entre l'affichage et le retrait : le serveur refuse.
      api.pasAdmin = true;
      await renderRouter(routes, { initialUrl: '/groupes/groupe-1/plus' });
      await fireEvent.press(await screen.findByText('Retirer'));
      await fireEvent.press(screen.getByText('Oui, retirer'));
      expect(
        await screen.findByText('Seul l’administrateur du groupe peut faire cette action.'),
      ).toBeTruthy();
      expect(screen.getByText('sam')).toBeTruthy();
    });
  });

  describe('transfert du rôle d’administrateur (T02.7)', () => {
    it('l’administrateur choisit un membre, confirme, puis peut quitter le groupe', async () => {
      api.membres.set('groupe-1', [
        { utilisateurId: ID_MOI, pseudo: 'moi', role: 'ADMIN' },
        { utilisateurId: 'u-sam', pseudo: 'sam', role: 'MEMBRE' },
      ]);
      await renderRouter(routes, { initialUrl: '/groupes/groupe-1/plus' });
      await fireEvent.press(await screen.findByText('Transférer mon rôle'));
      // En mode choix, la liste propose « Choisir » à la place de « Retirer ».
      expect(screen.queryByText('Retirer')).toBeNull();
      await fireEvent.press(screen.getByText('Choisir'));
      expect(screen.getByText('Nommer sam administrateur ?')).toBeTruthy();
      await fireEvent.press(screen.getByText('Annuler'));
      expect(api.transfertsAdmin).toEqual([]);

      await fireEvent.press(screen.getByText('Choisir'));
      await fireEvent.press(screen.getByText('Oui, transférer'));

      expect(await screen.findByText('Quitter le groupe')).toBeTruthy();
      expect(api.transfertsAdmin).toEqual([['groupe-1', 'u-sam']]);
      expect(screen.queryByText('Nommer sam administrateur ?')).toBeNull();
      expect(screen.queryByText('Transférer mon rôle')).toBeNull();
      expect(screen.queryByText('Retirer')).toBeNull();
    });

    it('n’est proposé ni à un simple membre ni au dernier membre', async () => {
      api.membres.set('groupe-1', [
        { utilisateurId: 'u-lea', pseudo: 'lea', role: 'ADMIN' },
        { utilisateurId: ID_MOI, pseudo: 'moi', role: 'MEMBRE' },
      ]);
      await renderRouter(routes, { initialUrl: '/groupes/groupe-1/plus' });
      expect(await screen.findByText('lea')).toBeTruthy();
      expect(screen.queryByText('Transférer mon rôle')).toBeNull();
    });

    it('affiche le refus de l’API, ferme la confirmation et relit la liste', async () => {
      api.membres.set('groupe-1', [
        { utilisateurId: ID_MOI, pseudo: 'moi', role: 'ADMIN' },
        { utilisateurId: 'u-sam', pseudo: 'sam', role: 'MEMBRE' },
      ]);
      api.pasAdmin = true;
      await renderRouter(routes, { initialUrl: '/groupes/groupe-1/plus' });
      await fireEvent.press(await screen.findByText('Transférer mon rôle'));
      await fireEvent.press(screen.getByText('Choisir'));
      await fireEvent.press(screen.getByText('Oui, transférer'));
      expect(
        await screen.findByText('Seul l’administrateur du groupe peut faire cette action.'),
      ).toBeTruthy();
      expect(api.transfertsAdmin).toEqual([]);
      expect(screen.queryByText('Nommer sam administrateur ?')).toBeNull();
      expect(screen.queryByText('Choisir')).toBeNull();
      expect(api.appels().filter((c) => c === '/groupes/groupe-1/membres').length).toBeGreaterThan(
        1,
      );
    });
  });

  describe('quitter le groupe (T02.6)', () => {
    it('un membre quitte après confirmation et revient à « Mes groupes »', async () => {
      api.membres.set('groupe-1', [
        { utilisateurId: 'u-lea', pseudo: 'lea', role: 'ADMIN' },
        { utilisateurId: ID_MOI, pseudo: 'moi', role: 'MEMBRE' },
      ]);
      await renderRouter(routes, { initialUrl: '/groupes/groupe-1/plus' });

      await fireEvent.press(await screen.findByText('Quitter le groupe'));
      expect(screen.getByText('Quitter le groupe ?')).toBeTruthy();
      expect(
        screen.getByText('Tu perdras l’accès au groupe ; tes dépenses restent dans les soldes.'),
      ).toBeTruthy();
      await fireEvent.press(screen.getByText('Annuler'));
      expect(screen.queryByText('Quitter le groupe ?')).toBeNull();
      expect(api.departs).toEqual([]);

      await fireEvent.press(screen.getByText('Quitter le groupe'));
      await fireEvent.press(screen.getByText('Oui, quitter'));

      expect(await screen.findByText('Mes groupes')).toBeTruthy();
      expect(api.departs).toEqual(['groupe-1']);
    });

    it('l’administrateur doit d’abord transférer son rôle s’il reste des membres', async () => {
      api.membres.set('groupe-1', [
        { utilisateurId: ID_MOI, pseudo: 'moi', role: 'ADMIN' },
        { utilisateurId: 'u-sam', pseudo: 'sam', role: 'MEMBRE' },
      ]);
      await renderRouter(routes, { initialUrl: '/groupes/groupe-1/plus' });

      expect(await screen.findByText(/transfère d’abord ton rôle/)).toBeTruthy();
      expect(screen.queryByText('Quitter le groupe')).toBeNull();
    });

    it('le dernier membre est prévenu que le groupe sera supprimé', async () => {
      api.membres.set('groupe-1', [{ utilisateurId: ID_MOI, pseudo: 'moi', role: 'ADMIN' }]);
      await renderRouter(routes, { initialUrl: '/groupes/groupe-1/plus' });

      await fireEvent.press(await screen.findByText('Quitter le groupe'));
      expect(
        screen.getByText(
          'Tu es le dernier membre : le groupe et toutes ses données seront supprimés.',
        ),
      ).toBeTruthy();
      await fireEvent.press(screen.getByText('Oui, quitter'));

      expect(await screen.findByText('Mes groupes')).toBeTruthy();
      expect(api.departs).toEqual(['groupe-1']);
    });

    it('affiche le refus de l’API et reste sur l’écran', async () => {
      api.membres.set('groupe-1', [
        { utilisateurId: 'u-lea', pseudo: 'lea', role: 'ADMIN' },
        { utilisateurId: ID_MOI, pseudo: 'moi', role: 'MEMBRE' },
      ]);
      await renderRouter(routes, { initialUrl: '/groupes/groupe-1/plus' });
      await fireEvent.press(await screen.findByText('Quitter le groupe'));
      // Retiré entre l'affichage et le départ : le serveur refuse.
      api.membres.delete('groupe-1');
      await fireEvent.press(screen.getByText('Oui, quitter'));

      expect(await screen.findByText('Tu n’as pas accès à ce groupe.')).toBeTruthy();
      expect(api.departs).toEqual([]);
    });
  });
});
