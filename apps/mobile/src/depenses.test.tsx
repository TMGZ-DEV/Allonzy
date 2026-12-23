// Création, liste (T04.1), détail (T04.2), modification et suppression (T04.5) et coût total (T04.3) des dépenses du groupe : vraies routes, API simulée.
import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import * as SecureStore from 'expo-secure-store';
import { fireEvent, renderRouter, screen } from 'expo-router/testing-library';
import path from 'node:path';

import {
  aujourdhui,
  DATE_SAISIE_MAX,
  jourCourt,
  jourLong,
  moisAffiche,
  periodeAffichee,
  versJour,
} from './dates';
import { type ApiSimulee, ID_MOI, simulerApi } from './test/apiSimulee';
import { confirmer } from './test/gestes';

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

/** Ouvre le formulaire depuis l'onglet Dépenses vide. */
async function ouvrirFormulaire() {
  await renderRouter(routes, { initialUrl: '/groupes/groupe-1/depenses' });
  expect(await screen.findByText('Aucune dépense')).toBeTruthy();
  await fireEvent.press(screen.getByText('Ajouter une dépense'));
  expect(await screen.findByText('Pour qui ? (parts égales)')).toBeTruthy();
}

describe('dates', () => {
  it('affiche une période sans répéter le mois ni l’année communs', () => {
    expect(periodeAffichee('2027-04-12', '2027-04-19')).toBe('12 – 19 avr. 2027');
    expect(periodeAffichee('2027-03-28', '2027-04-02')).toBe('28 mars – 2 avr. 2027');
    expect(periodeAffichee('2026-12-30', '2027-01-02')).toBe('30 déc. 2026 – 2 janv. 2027');
    expect(periodeAffichee('2027-05-01', '2027-05-01')).toBe('1 mai 2027');
  });

  it('donne le jour local de l’appareil au format de l’API', () => {
    expect(aujourdhui(new Date(2026, 0, 5, 23, 30))).toBe('2026-01-05');
  });

  it('convertit les jours entre saisie et API', () => {
    expect(versJour('3/4/2027')).toBe('2027-04-03');
    expect(versJour('2027-04-03')).toBeNull();
    expect(jourCourt('2027-04-03')).toBe('3 avr.');
    expect(moisAffiche('2026-08-03')).toBe('Août 2026');
  });

  it('relit les dates qu’elle affiche, quel que soit le mois', () => {
    for (let mois = 1; mois <= 12; mois += 1) {
      const jour = `2027-${String(mois).padStart(2, '0')}-28`;
      expect(jourLong(jour).length).toBeLessThanOrEqual(DATE_SAISIE_MAX);
      expect(versJour(jourLong(jour))).toBe(jour);
    }
  });
});

describe('Dépenses du groupe', () => {
  it('crée une dépense (moi payeur, tous participants, aujourd’hui) et la montre dans la liste', async () => {
    await ouvrirFormulaire();
    expect(screen.getByLabelText('Date').props.value).toBe(jourLong(aujourdhui()));
    expect(await screen.findByRole('radio', { name: 'Toi', checked: true })).toBeTruthy();

    await fireEvent.changeText(screen.getByLabelText('Titre'), 'Restaurant');
    await fireEvent.changeText(screen.getByLabelText('Montant (€)'), '45,90');
    // La part de chacun suit le montant.
    expect(screen.getAllByText(/^15,30\s€$/)).toHaveLength(3);
    await fireEvent.press(screen.getByText('Ajouter la dépense'));

    expect(await screen.findByText('Restaurant')).toBeTruthy();
    expect(screen.getByLabelText(/^Coût total du voyage : 45,90/)).toBeTruthy();
    expect(screen.getByText(/^soit 15,30\s€ par personne$/)).toBeTruthy();
    expect(screen.getByText(`Payé par Toi · ${jourCourt(aujourdhui())}`)).toBeTruthy();
    expect(api.depensesRecues).toEqual([
      [
        'groupe-1',
        {
          titre: 'Restaurant',
          montantCentimes: 4590,
          payeurId: ID_MOI,
          participantIds: [ID_MOI, SAM, TOM],
          date: aujourdhui(),
        },
      ],
    ]);
  });

  it('met à jour le coût total du voyage, dans la devise du groupe, après chaque ajout', async () => {
    await ouvrirFormulaire();
    const ajouterDepense = async (titre: string, montant: string) => {
      await fireEvent.changeText(screen.getByLabelText('Titre'), titre);
      await fireEvent.changeText(screen.getByLabelText('Montant (€)'), montant);
      await fireEvent.press(screen.getByText('Ajouter la dépense'));
      expect(await screen.findByText(titre)).toBeTruthy();
    };
    await ajouterDepense('Train', '12,50');
    expect(screen.getByLabelText(/^Coût total du voyage : 12,50\s€$/)).toBeTruthy();

    await fireEvent.press(screen.getByText('Ajouter une dépense'));
    expect(await screen.findByText('Pour qui ? (parts égales)')).toBeTruthy();
    await ajouterDepense('Hôtel', '80');
    expect(screen.getByLabelText(/^Coût total du voyage : 92,50\s€$/)).toBeTruthy();
  });

  it('change le payeur, décoche un participant et prend la date saisie', async () => {
    await ouvrirFormulaire();
    await fireEvent.changeText(screen.getByLabelText('Titre'), 'Essence');
    await fireEvent.changeText(screen.getByLabelText('Montant (€)'), '60');
    await fireEvent.changeText(screen.getByLabelText('Date'), '02/04/2027');
    await fireEvent.press(await screen.findByRole('radio', { name: 'sam' }));
    expect(screen.getByRole('radio', { name: 'sam', checked: true })).toBeTruthy();
    await fireEvent.press(screen.getByRole('checkbox', { name: /tom/ }));
    expect(screen.getByRole('checkbox', { name: /tom/ }).props.accessibilityState).toMatchObject({
      checked: false,
    });

    await fireEvent.press(screen.getByText('Ajouter la dépense'));
    expect(await screen.findByText('Essence')).toBeTruthy();
    expect(api.depensesRecues[0]?.[1]).toEqual({
      titre: 'Essence',
      montantCentimes: 6000,
      payeurId: SAM,
      participantIds: [ID_MOI, SAM],
      date: '2027-04-02',
    });
  });

  it('refuse un formulaire incomplet ou un montant invalide, sans appeler l’API', async () => {
    await ouvrirFormulaire();
    await fireEvent.changeText(screen.getByLabelText('Montant (€)'), '12,345');
    for (const pseudo of ['Toi', 'sam', 'tom']) {
      await fireEvent.press(screen.getByRole('checkbox', { name: new RegExp(pseudo) }));
    }
    await fireEvent.press(screen.getByText('Ajouter la dépense'));

    expect(await screen.findByText('Donne un titre à la dépense')).toBeTruthy();
    expect(screen.getByText(/2 décimales au plus/)).toBeTruthy();
    expect(screen.getByText('Coche au moins un participant')).toBeTruthy();

    await fireEvent.changeText(screen.getByLabelText('Montant (€)'), '0');
    await fireEvent.press(screen.getByText('Ajouter la dépense'));
    expect(await screen.findByText(/supérieur à zéro/)).toBeTruthy();
    expect(api.depensesRecues).toEqual([]);
  });

  it('affiche le refus de l’API à un non-membre', async () => {
    await renderRouter(routes, { initialUrl: '/groupes/groupe-2/depenses' });
    expect(await screen.findByText('Tu n’as pas accès à ce groupe.')).toBeTruthy();
  });
});

describe('Détail d’une dépense', () => {
  beforeEach(() => {
    api.depenses.set('groupe-1', [
      {
        id: 'depense-taxi',
        titre: 'Taxi',
        montantCentimes: 1000,
        devise: 'EUR',
        date: '2027-04-03',
        payeur: { utilisateurId: SAM, pseudo: 'sam' },
        participants: [
          { utilisateurId: ID_MOI, pseudo: 'lea', partCentimes: 334 },
          { utilisateurId: SAM, pseudo: 'sam', partCentimes: 333 },
          { utilisateurId: TOM, pseudo: 'tom', partCentimes: 333 },
        ],
        peutModifier: true,
      },
    ]);
  });

  it('s’ouvre depuis la liste et montre montant, payeur, date et part de chacun', async () => {
    await renderRouter(routes, { initialUrl: '/groupes/groupe-1/depenses' });
    await fireEvent.press(await screen.findByText('Taxi'));

    expect(await screen.findByText('Participants · 3')).toBeTruthy();
    expect(screen.getByText(/10,00/)).toBeTruthy();
    expect(screen.getByText('Payé par sam · 3 avr. 2027')).toBeTruthy();
    // Le nom et l'avatar.
    expect(screen.getAllByText('Toi')).toHaveLength(2);
    expect(screen.getByText(/3,34/)).toBeTruthy();
    expect(screen.getAllByText(/3,33/)).toHaveLength(2);

    await fireEvent.press(screen.getByRole('button', { name: 'Dépenses' }));
    expect(await screen.findByText('Ajouter une dépense')).toBeTruthy();
  });

  it('affiche l’erreur de l’API pour une dépense introuvable', async () => {
    await renderRouter(routes, { initialUrl: '/depense/groupe-1/inconnue' });
    expect(await screen.findByText('Cette dépense n’existe pas.')).toBeTruthy();
  });

  it('nomme « Toi » le payeur quand c’est l’utilisateur connecté et revient à la liste sans historique', async () => {
    const [taxi] = api.depenses.get('groupe-1') ?? [];
    if (taxi) taxi.payeur = { utilisateurId: ID_MOI, pseudo: 'lea' };
    await renderRouter(routes, { initialUrl: '/depense/groupe-1/depense-taxi' });
    expect(await screen.findByText('Payé par Toi · 3 avr. 2027')).toBeTruthy();

    await fireEvent.press(screen.getByRole('button', { name: 'Dépenses' }));
    expect(await screen.findByText('Ajouter une dépense')).toBeTruthy();
  });

  it('refuse le détail à qui n’est pas membre du groupe', async () => {
    await renderRouter(routes, { initialUrl: '/depense/groupe-inconnu/depense-taxi' });
    expect(await screen.findByText('Tu n’as pas accès à ce groupe.')).toBeTruthy();
  });
});

describe('Modifier ou supprimer une dépense', () => {
  beforeEach(() => {
    api.depenses.set('groupe-1', [
      {
        id: 'depense-taxi',
        titre: 'Taxi',
        montantCentimes: 1000,
        devise: 'EUR',
        date: '2027-04-03',
        payeur: { utilisateurId: SAM, pseudo: 'sam' },
        participants: [
          { utilisateurId: ID_MOI, pseudo: 'lea', partCentimes: 334 },
          { utilisateurId: SAM, pseudo: 'sam', partCentimes: 333 },
          { utilisateurId: TOM, pseudo: 'tom', partCentimes: 333 },
        ],
        peutModifier: true,
      },
    ]);
  });

  it('cache Modifier et Supprimer à qui ne peut pas modifier la dépense', async () => {
    const [taxi] = api.depenses.get('groupe-1') ?? [];
    if (taxi) taxi.peutModifier = false;
    await renderRouter(routes, { initialUrl: '/depense/groupe-1/depense-taxi' });
    expect(await screen.findByText('Participants · 3')).toBeTruthy();
    expect(screen.queryByText('Modifier')).toBeNull();
    expect(screen.queryByText('Supprimer')).toBeNull();
  });

  it('demande confirmation avant de supprimer, puis revient à la liste sans la dépense', async () => {
    await renderRouter(routes, { initialUrl: '/groupes/groupe-1/depenses' });
    await fireEvent.press(await screen.findByText('Taxi'));
    await fireEvent.press(await screen.findByText('Supprimer'));
    expect(screen.getByText('Supprimer cette dépense ?')).toBeTruthy();
    expect(api.suppressions).toEqual([]);

    await fireEvent.press(screen.getByText('Annuler'));
    expect(screen.queryByText('Supprimer cette dépense ?')).toBeNull();
    expect(api.suppressions).toEqual([]);

    await fireEvent.press(screen.getByText('Supprimer'));
    await confirmer('Supprimer');
    expect(await screen.findByText('Aucune dépense')).toBeTruthy();
    expect(api.suppressions).toEqual(['depense-taxi']);
  });

  it('affiche le refus de l’API quand la suppression est refusée', async () => {
    await renderRouter(routes, { initialUrl: '/depense/groupe-1/depense-taxi' });
    await fireEvent.press(await screen.findByText('Supprimer'));
    // L'administrateur a changé entre-temps : l'API refuse.
    const [taxi] = api.depenses.get('groupe-1') ?? [];
    if (taxi) taxi.peutModifier = false;
    await confirmer('Supprimer');
    expect(await screen.findByText('Seul l’auteur peut la modifier.')).toBeTruthy();
  });

  it('ouvre le formulaire prérempli, enregistre et montre les nouvelles parts', async () => {
    await renderRouter(routes, { initialUrl: '/depense/groupe-1/depense-taxi' });
    await fireEvent.press(await screen.findByText('Modifier'));
    expect(await screen.findByText('Modifier la dépense')).toBeTruthy();
    expect((await screen.findByLabelText('Titre')).props.value).toBe('Taxi');
    expect((await screen.findByLabelText('Montant (€)')).props.value).toBe('10,00');
    expect(screen.getByLabelText('Date').props.value).toBe('3 avr. 2027');
    expect(await screen.findByRole('radio', { name: 'sam', checked: true })).toBeTruthy();

    await fireEvent.changeText(screen.getByLabelText('Montant (€)'), '12');
    await fireEvent.press(screen.getByRole('checkbox', { name: /tom/ }));
    await fireEvent.press(screen.getByText('Enregistrer les modifications'));

    expect(await screen.findByText('Participants · 2')).toBeTruthy();
    expect(api.modificationsRecues).toEqual([
      [
        'depense-taxi',
        {
          titre: 'Taxi',
          montantCentimes: 1200,
          payeurId: SAM,
          participantIds: [ID_MOI, SAM],
          date: '2027-04-03',
        },
      ],
    ]);
    expect(screen.getAllByText(/6,00/)).toHaveLength(2);
  });

  it('prévient qu’un participant parti du groupe sera retiré de la dépense', async () => {
    api.membres.set('groupe-1', [
      { utilisateurId: ID_MOI, pseudo: 'lea', role: 'ADMIN' },
      { utilisateurId: SAM, pseudo: 'sam', role: 'MEMBRE' },
    ]);
    await renderRouter(routes, { initialUrl: '/modifier-depense/groupe-1/depense-taxi' });
    expect(
      await screen.findByText(
        'tom : parti du groupe, sa part sera répartie entre les participants cochés.',
      ),
    ).toBeTruthy();
  });
});
