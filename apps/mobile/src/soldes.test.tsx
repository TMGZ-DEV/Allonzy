// Soldes du groupe (T04.4), remboursements (T04.6) et remboursements effectués (T04.7) dans l'onglet Dépenses : vraies routes, API simulée.
import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import * as SecureStore from 'expo-secure-store';
import { fireEvent, renderRouter, screen } from 'expo-router/testing-library';
import path from 'node:path';

import { type ApiSimulee, ID_MOI, simulerApi } from './test/apiSimulee';

const SAM = '00000000-0000-4000-8000-00000000000a';
const TOM = '00000000-0000-4000-8000-00000000000b';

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
  // « lea » est l'utilisateur connecté.
  api.membres.set('groupe-1', [
    { utilisateurId: ID_MOI, pseudo: 'lea', role: 'ADMIN' },
    { utilisateurId: SAM, pseudo: 'sam', role: 'MEMBRE' },
    { utilisateurId: TOM, pseudo: 'tom', role: 'MEMBRE' },
  ]);
});

/** Montant affiché, espaces insécables et signe moins typographique compris. */
const montant = (signe: '+' | '-', valeur: string) =>
  new RegExp(`^${signe === '+' ? '\\+' : '[-−]'}${valeur}\\s€$`);

/** Segment « Dépenses » de l'écran ; l'onglet du bas porte le même nom. */
async function ouvrirVueDepenses() {
  const [segment] = screen.getAllByRole('tab', { name: 'Dépenses' });
  if (segment) await fireEvent.press(segment);
}

describe('Soldes du groupe', () => {
  it('montre tout le monde à 0 €, puis les soldes à jour après une nouvelle dépense', async () => {
    await renderRouter(routes, { initialUrl: '/groupes/groupe-1/depenses' });
    await fireEvent.press(await screen.findByRole('tab', { name: 'Soldes' }));
    expect(await screen.findByText(/^Tout le monde est à 0,00\s€\.$/)).toBeTruthy();
    expect(screen.getByText('Comptes soldés')).toBeTruthy();
    expect(screen.getAllByText('Toi')).not.toHaveLength(0);

    await ouvrirVueDepenses();
    await fireEvent.press(await screen.findByText('Ajouter une dépense'));
    await fireEvent.changeText(await screen.findByLabelText('Titre'), 'Taxi');
    await fireEvent.changeText(screen.getByLabelText('Montant (€)'), '10');
    expect(await screen.findByRole('radio', { name: 'Toi', checked: true })).toBeTruthy();
    await fireEvent.press(screen.getByText('Ajouter la dépense'));
    expect(await screen.findByText('Taxi')).toBeTruthy();

    await fireEvent.press(screen.getByRole('tab', { name: 'Soldes' }));
    // 10 € / 3 = 3,34 (lea, arrivée la première) + 3,33 + 3,33 ; lea a payé.
    expect(await screen.findByText(montant('+', '6,66'))).toBeTruthy();
    expect(screen.getAllByText(montant('-', '3,33'))).toHaveLength(2);
    expect(screen.getAllByText('Toi')).not.toHaveLength(0);
    expect(screen.getByText('sam')).toBeTruthy();
    expect(screen.getAllByText('doit rembourser')).toHaveLength(2);
  });

  it('garde le solde d’un membre parti et le signale', async () => {
    api.soldes.set('groupe-1', {
      devise: 'EUR',
      soldes: [
        { utilisateurId: ID_MOI, pseudo: 'lea', soldeCentimes: -4250, parti: false },
        { utilisateurId: SAM, pseudo: 'sam', soldeCentimes: 4250, parti: true },
        { utilisateurId: TOM, pseudo: 'tom', soldeCentimes: 0, parti: false },
      ],
    });
    await renderRouter(routes, { initialUrl: '/groupes/groupe-1/depenses' });
    await fireEvent.press(await screen.findByRole('tab', { name: 'Soldes' }));

    expect(await screen.findByText(montant('+', '42,50'))).toBeTruthy();
    expect(screen.getByText('A quitté le groupe · doit recevoir')).toBeTruthy();
    expect(screen.getByText(montant('-', '42,50'))).toBeTruthy();
    expect(screen.getByText('à jour')).toBeTruthy();
  });

  it('affiche le refus de l’API à un non-membre', async () => {
    await renderRouter(routes, { initialUrl: '/groupes/groupe-2/depenses' });
    await fireEvent.press(await screen.findByRole('tab', { name: 'Soldes' }));
    expect(await screen.findAllByText('Tu n’as pas accès à ce groupe.')).not.toHaveLength(0);
  });
});

describe('Remboursements', () => {
  it('dit qui doit combien à qui, en tutoyant l’utilisateur connecté', async () => {
    const ZOE = '00000000-0000-4000-8000-00000000000c';
    api.soldes.set('groupe-1', {
      devise: 'EUR',
      soldes: [
        { utilisateurId: ID_MOI, pseudo: 'lea', soldeCentimes: -1550, parti: false },
        { utilisateurId: SAM, pseudo: 'sam', soldeCentimes: -2601, parti: false },
        { utilisateurId: TOM, pseudo: 'tom', soldeCentimes: 6401, parti: true },
        { utilisateurId: ZOE, pseudo: 'zoe', soldeCentimes: -2250, parti: false },
      ],
    });
    await renderRouter(routes, { initialUrl: '/groupes/groupe-1/depenses' });
    await fireEvent.press(await screen.findByRole('tab', { name: 'Soldes' }));

    // Les remboursements des autres tiennent en une phrase.
    expect(
      await screen.findByText(/^sam doit 26,01\s€ à tom · zoe doit 22,50\s€ à tom$/),
    ).toBeTruthy();
    expect(screen.getByText(/^Tu dois 15,50\s€ à tom$/)).toBeTruthy();
    expect(screen.getAllByText('tom a quitté le groupe')).toHaveLength(1);
  });

  it('suit les nouvelles dépenses et annonce des comptes soldés', async () => {
    await renderRouter(routes, { initialUrl: '/groupes/groupe-1/depenses' });
    await fireEvent.press(await screen.findByRole('tab', { name: 'Soldes' }));
    expect(
      await screen.findByText('Aucun remboursement à faire : les comptes sont soldés.'),
    ).toBeTruthy();

    await ouvrirVueDepenses();
    await fireEvent.press(await screen.findByText('Ajouter une dépense'));
    await fireEvent.changeText(await screen.findByLabelText('Titre'), 'Taxi');
    await fireEvent.changeText(screen.getByLabelText('Montant (€)'), '10');
    expect(await screen.findByRole('radio', { name: 'Toi', checked: true })).toBeTruthy();
    await fireEvent.press(screen.getByText('Ajouter la dépense'));
    expect(await screen.findByText('Taxi')).toBeTruthy();

    await fireEvent.press(screen.getByRole('tab', { name: 'Soldes' }));
    // lea a payé 10 € pour trois : sam et tom lui doivent 3,33 € chacun.
    expect(await screen.findByText(/^sam te doit 3,33\s€$/)).toBeTruthy();
    expect(screen.getByText(/^tom te doit 3,33\s€$/)).toBeTruthy();
  });
});

describe('Remboursement effectué', () => {
  beforeEach(() => {
    api.soldes.set('groupe-1', {
      devise: 'EUR',
      soldes: [
        { utilisateurId: ID_MOI, pseudo: 'lea', soldeCentimes: -1000, parti: false },
        { utilisateurId: SAM, pseudo: 'sam', soldeCentimes: 1500, parti: false },
        { utilisateurId: TOM, pseudo: 'tom', soldeCentimes: -500, parti: false },
      ],
    });
  });

  it('marque son remboursement après confirmation, puis annonce des comptes soldés', async () => {
    await renderRouter(routes, { initialUrl: '/groupes/groupe-1/depenses' });
    await fireEvent.press(await screen.findByRole('tab', { name: 'Soldes' }));
    expect(await screen.findByText(/^Tu dois 10,00\s€ à sam$/)).toBeTruthy();
    // Seule la ligne qui concerne lea porte l'action ; tom doit à sam sans elle.
    expect(screen.getByText(/^tom doit 5,00\s€ à sam$/)).toBeTruthy();
    expect(screen.getAllByText('Marquer comme remboursé')).toHaveLength(1);
    expect(screen.queryByText('Comptes soldés')).toBeNull();

    await fireEvent.press(screen.getByText('Marquer comme remboursé'));
    expect(screen.getByText(/^Marquer 10,00\s€ comme remboursés \?$/)).toBeTruthy();
    await fireEvent.press(screen.getByText('C’est remboursé'));

    expect(await screen.findByText(montant('+', '5,00'))).toBeTruthy();
    expect(api.remboursementsRecus).toEqual([
      ['groupe-1', { deId: ID_MOI, aId: SAM, montantCentimes: 1000 }],
    ]);
    expect(screen.queryByText(/^Tu dois/)).toBeNull();
    expect(screen.queryByText('Marquer comme remboursé')).toBeNull();
    expect(screen.getByText('à jour')).toBeTruthy();
  });

  it('montre « Comptes soldés » quand le dernier remboursement est marqué', async () => {
    api.soldes.set('groupe-1', {
      devise: 'EUR',
      soldes: [
        { utilisateurId: ID_MOI, pseudo: 'lea', soldeCentimes: 700, parti: false },
        { utilisateurId: SAM, pseudo: 'sam', soldeCentimes: -700, parti: false },
        { utilisateurId: TOM, pseudo: 'tom', soldeCentimes: 0, parti: false },
      ],
    });
    await renderRouter(routes, { initialUrl: '/groupes/groupe-1/depenses' });
    await fireEvent.press(await screen.findByRole('tab', { name: 'Soldes' }));
    // Le bénéficiaire aussi peut marquer le remboursement.
    expect(await screen.findByText(/^sam te doit 7,00\s€$/)).toBeTruthy();
    await fireEvent.press(screen.getByText('Marquer comme remboursé'));
    await fireEvent.press(screen.getByText('C’est remboursé'));

    expect(await screen.findByText('Comptes soldés')).toBeTruthy();
    expect(screen.getByText('Aucun remboursement à faire : les comptes sont soldés.')).toBeTruthy();
    expect(api.remboursementsRecus).toEqual([
      ['groupe-1', { deId: SAM, aId: ID_MOI, montantCentimes: 700 }],
    ]);
  });

  it('affiche le refus de l’API et relit les soldes', async () => {
    api.remboursementRefuse = true;
    await renderRouter(routes, { initialUrl: '/groupes/groupe-1/depenses' });
    await fireEvent.press(await screen.findByRole('tab', { name: 'Soldes' }));
    await fireEvent.press(await screen.findByText('Marquer comme remboursé'));
    const lectures = api.fetch.mock.calls.length;
    await fireEvent.press(screen.getByText('C’est remboursé'));

    expect(await screen.findByText('Ce remboursement dépasse ce qui reste à payer.')).toBeTruthy();
    expect(api.remboursementsRecus).toEqual([]);
    expect(
      api.fetch.mock.calls
        .slice(lectures)
        .some(([url]) => (url as string).endsWith('/groupes/groupe-1/soldes')),
    ).toBe(true);
  });
});
