// Écran « Inviter des membres » (T02.2) : lien régénérable et ajout par pseudo (vraies routes, API simulée).
import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import * as SecureStore from 'expo-secure-store';
import { fireEvent, renderRouter, screen } from 'expo-router/testing-library';
import path from 'node:path';
import { Share } from 'react-native';

import { type ApiSimulee, simulerApi } from '../test/apiSimulee';
import { invitationEnAttente } from './attente';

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

const routes = path.join(__dirname, '..', 'app');
const CLE_JETON = 'allonzy.jetonRafraichissement';
let api: ApiSimulee;

beforeEach(async () => {
  await invitationEnAttente.oublier();
  api = simulerApi();
  api.pseudosExistants.add('tom');
  global.fetch = api.fetch;
  await SecureStore.setItemAsync(CLE_JETON, 'rafraichissement-0');
  api.jetonsValides.add('rafraichissement-0');
});

async function ouvrirInviter() {
  await renderRouter(routes, { initialUrl: '/groupes/groupe-1/plus' });
  await fireEvent.press(await screen.findByText('Inviter des membres'));
  expect(await screen.findByText('Par pseudo')).toBeTruthy();
  expect(screen).toHavePathname('/inviter/groupe-1');
}

describe('Inviter des membres', () => {
  it('crée un lien, le partage, puis le régénère', async () => {
    const partage = jest
      .spyOn(Share, 'share')
      .mockResolvedValue({ action: 'sharedAction', activityType: undefined });
    await ouvrirInviter();

    await fireEvent.press(screen.getByText('Créer un lien'));
    expect(await screen.findByText('https://allonzy.exemple/invitation/code-1')).toBeTruthy();
    expect(screen.getByText(/Valable jusqu’au \d{2}\/\d{2}\/2027/)).toBeTruthy();

    await fireEvent.press(screen.getByText('Partager le lien'));
    expect(partage.mock.calls[0]?.[0]).toMatchObject({
      message: expect.stringContaining('https://allonzy.exemple/invitation/code-1') as unknown,
    });

    await fireEvent.press(screen.getByText('Créer un nouveau lien'));
    expect(await screen.findByText('https://allonzy.exemple/invitation/code-2')).toBeTruthy();
    expect(screen.queryByText('https://allonzy.exemple/invitation/code-1')).toBeNull();
    expect(api.liensCrees).toEqual(['groupe-1', 'groupe-1']);
  });

  it('ajoute un compte par pseudo et refuse un doublon', async () => {
    await ouvrirInviter();
    const champ = screen.getByLabelText('Pseudo');

    await fireEvent.changeText(champ, ' Tom ');
    await fireEvent.press(screen.getByText('Ajouter au groupe'));
    expect(await screen.findByText('Tom fait maintenant partie du groupe.')).toBeTruthy();
    expect(api.membresAjoutes).toEqual([['groupe-1', 'tom']]);

    await fireEvent.changeText(champ, 'tom');
    await fireEvent.press(screen.getByText('Ajouter au groupe'));
    expect(await screen.findByText('Cette personne fait déjà partie du groupe.')).toBeTruthy();
  });

  it('montre les refus : pseudo invalide, inconnu, utilisateur non administrateur', async () => {
    await ouvrirInviter();
    const champ = screen.getByLabelText('Pseudo');

    await fireEvent.changeText(champ, 'a');
    await fireEvent.press(screen.getByText('Ajouter au groupe'));
    expect(await screen.findByText('Au moins 3 caractères')).toBeTruthy();
    expect(api.membresAjoutes).toEqual([]);

    await fireEvent.changeText(champ, 'inconnu');
    await fireEvent.press(screen.getByText('Ajouter au groupe'));
    expect(await screen.findByText('Aucun compte ne porte ce pseudo.')).toBeTruthy();

    api.pasAdmin = true;
    await fireEvent.press(screen.getByText('Créer un lien'));
    expect(
      await screen.findByText('Seul l’administrateur du groupe peut faire cette action.'),
    ).toBeTruthy();
  });
});
