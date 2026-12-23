// Disponibilités des membres (T09.1, retrait T09.2, meilleurs créneaux T09.3), ouvertes depuis l'onglet Plus : vraies routes, API simulée.
import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import * as SecureStore from 'expo-secure-store';
import { fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';
import path from 'node:path';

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

const dispo = (id: string, debut: string, fin: string, utilisateurId: string, pseudo: string) => ({
  id,
  debut,
  fin,
  membre: { utilisateurId, pseudo },
  creeLe: '2026-12-01T10:00:00.000Z',
});

const ouvrir = () => renderRouter(routes, { initialUrl: '/disponibilites/groupe-1' });

describe('Disponibilités', () => {
  it('s’ouvre depuis l’onglet Plus', async () => {
    await renderRouter(routes, { initialUrl: '/groupes/groupe-1/plus' });
    await fireEvent.press(await screen.findByText('Disponibilités'));
    expect(await screen.findByText('Aucune disponibilité')).toBeTruthy();
  });

  it('montre les disponibilités de chaque membre, les miennes d’abord', async () => {
    api.disponibilites.set('groupe-1', [
      dispo('d-1', '2027-04-01', '2027-04-03', SAM, 'sam'),
      dispo('d-2', '2027-04-05', '2027-04-05', ID_MOI, 'lea'),
      dispo('d-3', '2027-04-28', '2027-05-02', SAM, 'sam'),
    ]);
    await ouvrir();
    expect(await screen.findByText('5 avr. 2027')).toBeTruthy();
    expect(screen.getByText('1 – 3 avr. 2027')).toBeTruthy();
    expect(screen.getByText('28 avr. – 2 mai 2027')).toBeTruthy();
    // Une ligne par période : l'avatar puis le nom.
    const avatars = screen.getAllByRole('image', { name: /^(Toi|sam)$/ });
    expect(avatars.map((a) => a.props.accessibilityLabel as string)).toEqual(['Toi', 'sam', 'sam']);
  });

  it('ajoute une plage de jours, visible ensuite, et vide les champs', async () => {
    await ouvrir();
    await fireEvent.changeText(await screen.findByLabelText('Du'), '3/4/2027');
    await fireEvent.changeText(screen.getByLabelText('Au (facultatif)'), '06/04/2027');
    await fireEvent.press(screen.getByText('Ajouter mes disponibilités'));
    expect(await screen.findByText('3 – 6 avr. 2027')).toBeTruthy();
    expect(api.disponibilitesRecues).toEqual([
      ['groupe-1', { debut: '2027-04-03', fin: '2027-04-06' }],
    ]);
    await waitFor(() => {
      expect(screen.getByLabelText('Du').props.value).toBe('');
    });
    expect(screen.getByLabelText('Au (facultatif)').props.value).toBe('');
  });

  it('ajoute un seul jour quand « Au » est vide', async () => {
    await ouvrir();
    await fireEvent.changeText(await screen.findByLabelText('Du'), '10/04/2027');
    await fireEvent.press(screen.getByText('Ajouter mes disponibilités'));
    expect(await screen.findByText('10 avr. 2027')).toBeTruthy();
    expect(api.disponibilitesRecues).toEqual([
      ['groupe-1', { debut: '2027-04-10', fin: '2027-04-10' }],
    ]);
  });

  it('refuse une date de fin antérieure au début, sans envoyer', async () => {
    await ouvrir();
    await fireEvent.changeText(await screen.findByLabelText('Du'), '10/04/2027');
    await fireEvent.changeText(screen.getByLabelText('Au (facultatif)'), '09/04/2027');
    await fireEvent.press(screen.getByText('Ajouter mes disponibilités'));
    expect(
      await screen.findByText('La fin doit être le même jour que le début ou après'),
    ).toBeTruthy();
    expect(api.disponibilitesRecues).toEqual([]);
  });

  it('signale une date mal saisie sur le bon champ', async () => {
    await ouvrir();
    await fireEvent.press(await screen.findByText('Ajouter mes disponibilités'));
    expect(await screen.findAllByText('Date au format JJ/MM/AAAA')).toHaveLength(1);
    await fireEvent.changeText(screen.getByLabelText('Du'), '01/04/2027');
    await fireEvent.changeText(screen.getByLabelText('Au (facultatif)'), '31/02/2027');
    await fireEvent.press(screen.getByText('Ajouter mes disponibilités'));
    expect(await screen.findAllByText('Date au format JJ/MM/AAAA')).toHaveLength(1);
    expect(api.disponibilitesRecues).toEqual([]);
  });

  it('retire une de mes disponibilités après confirmation, sans bouton sur celles des autres', async () => {
    api.disponibilites.set('groupe-1', [
      dispo('d-1', '2027-04-01', '2027-04-03', SAM, 'sam'),
      dispo('d-2', '2027-04-05', '2027-04-05', ID_MOI, 'lea'),
      dispo('d-3', '2027-04-08', '2027-04-09', ID_MOI, 'lea'),
    ]);
    await ouvrir();
    expect(await screen.findByText('5 avr. 2027')).toBeTruthy();
    const [premier, ...autres] = screen.getAllByRole('button', { name: /^Retirer/ });
    expect(autres).toHaveLength(1);
    if (!premier) throw new Error('bouton Retirer absent');
    await fireEvent.press(premier);
    expect(screen.getByText('Retirer cette période ?')).toBeTruthy();
    expect(screen.getByText(/^« 5 avr\. 2027 » disparaîtra/)).toBeTruthy();
    await confirmer('Retirer');
    await waitFor(() => {
      expect(screen.queryByText('5 avr. 2027')).toBeNull();
    });
    expect(api.disponibilitesRetirees).toEqual([['groupe-1', 'd-2']]);
    expect(screen.getByText('8 – 9 avr. 2027')).toBeTruthy();
    expect(screen.getByText('1 – 3 avr. 2027')).toBeTruthy();
  });

  it('garde la disponibilité si le retrait est annulé', async () => {
    api.disponibilites.set('groupe-1', [dispo('d-2', '2027-04-05', '2027-04-05', ID_MOI, 'lea')]);
    await ouvrir();
    await fireEvent.press(await screen.findByRole('button', { name: /^Retirer/ }));
    await fireEvent.press(screen.getByText('Annuler'));
    expect(screen.getByText('5 avr. 2027')).toBeTruthy();
    expect(screen.queryByText('Retirer cette période ?')).toBeNull();
    expect(api.disponibilitesRetirees).toEqual([]);
  });

  it('relit la liste si la disponibilité est déjà retirée', async () => {
    api.disponibilites.set('groupe-1', [dispo('d-2', '2027-04-05', '2027-04-05', ID_MOI, 'lea')]);
    await ouvrir();
    await fireEvent.press(await screen.findByRole('button', { name: /^Retirer/ }));
    api.disponibilites.set('groupe-1', []);
    await confirmer('Retirer');
    expect(await screen.findByText('Aucune disponibilité')).toBeTruthy();
    expect(api.disponibilitesRetirees).toEqual([]);
  });

  it('classe les meilleurs créneaux, met le premier en évidence et nomme les membres', async () => {
    api.disponibilites.set('groupe-1', [
      dispo('d-1', '2027-04-01', '2027-04-10', SAM, 'sam'),
      dispo('d-2', '2027-04-04', '2027-04-06', ID_MOI, 'lea'),
    ]);
    await ouvrir();
    expect(await screen.findByText('Meilleur créneau')).toBeTruthy();
    const titres = screen.getAllByText(/ · \d+ jours?$/).map((t) => t.props.children as string);
    expect(titres).toEqual(['4 – 6 avr. 2027 · 3 jours', '1 – 10 avr. 2027 · 10 jours']);
    expect(screen.getByText('2 membres disponibles : toi, sam')).toBeTruthy();
    expect(screen.getByText('1 membre disponible : sam')).toBeTruthy();
  });

  it('règle la durée minimale et met à jour le classement après un ajout', async () => {
    api.disponibilites.set('groupe-1', [dispo('d-1', '2027-04-01', '2027-04-03', SAM, 'sam')]);
    await ouvrir();
    expect(await screen.findByText('1 – 3 avr. 2027 · 3 jours')).toBeTruthy();
    await fireEvent.press(screen.getByText('5 j'));
    expect(await screen.findByText('Aucun créneau')).toBeTruthy();
    await fireEvent.press(screen.getByText('1 j'));
    await fireEvent.changeText(screen.getByLabelText('Du'), '02/04/2027');
    await fireEvent.press(screen.getByText('Ajouter mes disponibilités'));
    expect(await screen.findByText('2 avr. 2027 · 1 jour')).toBeTruthy();
    expect(screen.getByText('2 membres disponibles : toi, sam')).toBeTruthy();
  });
});
