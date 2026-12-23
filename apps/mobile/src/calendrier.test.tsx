// Calendrier commun (T08.1, T08.2, T08.3) dans l'onglet Agenda du groupe : vraies routes, API simulée.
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

/** Ouvre l'onglet Agenda, vue Calendrier. */
async function ouvrirCalendrier() {
  await renderRouter(routes, { initialUrl: '/groupes/groupe-1/agenda' });
  await fireEvent.press(await screen.findByText('Calendrier'));
}

describe('Calendrier commun', () => {
  it('regroupe les activités des membres par jour, avec heure, lieu et auteur', async () => {
    const activite = (id: string, date: string, heure: string, titre: string) => ({
      id,
      titre,
      date,
      heure,
      lieu: id === 'a-1' ? 'Mitaka' : null,
      position: null,
      description: id === 'a-1' ? 'Billets à prendre avant' : null,
      auteur: { utilisateurId: SAM, pseudo: 'sam' },
      creeLe: '2026-12-01T10:00:00.000Z',
      peutSupprimer: true,
      peutModifier: true,
    });
    api.activites.set('groupe-1', [
      activite('a-1', '2027-04-03', '10:00', 'Musée Ghibli'),
      activite('a-2', '2027-04-03', '19:30', 'Izakaya'),
      activite('a-3', '2027-04-04', '08:00', 'Train pour Kyoto'),
    ]);
    await ouvrirCalendrier();
    expect(await screen.findByText('Musée Ghibli')).toBeTruthy();
    expect(screen.getByText('10:00')).toBeTruthy();
    expect(screen.getByText('Izakaya')).toBeTruthy();
    expect(screen.getByText('19:30')).toBeTruthy();
    expect(screen.getByText('Train pour Kyoto')).toBeTruthy();
    expect(screen.getByText('Mitaka')).toBeTruthy();
    expect(screen.getByText('Billets à prendre avant')).toBeTruthy();
    expect(screen.getAllByText('sam. 3 avr.')).toHaveLength(1);
    expect(screen.getByText('dim. 4 avr.')).toBeTruthy();
    expect(screen.getAllByText('Lieu à préciser · par sam')).toHaveLength(2);
  });

  it('ajoute une activité, qui apparaît à sa date dans le calendrier', async () => {
    await ouvrirCalendrier();
    expect(await screen.findByText('Calendrier vide')).toBeTruthy();
    await fireEvent.press(screen.getByText('Ajouter une activité'));
    await fireEvent.changeText(await screen.findByLabelText('Titre'), ' Onsen ');
    await fireEvent.changeText(screen.getByLabelText('Date'), '5/4/2027');
    await fireEvent.changeText(screen.getByLabelText('Heure'), '17h00');
    await fireEvent.changeText(screen.getByLabelText('Lieu (facultatif)'), 'Hakone');
    await fireEvent.press(screen.getByText('Ajouter au calendrier'));

    expect(await screen.findByText('Onsen')).toBeTruthy();
    expect(screen.getByText('17:00')).toBeTruthy();
    expect(screen.getByText('lun. 5 avr.')).toBeTruthy();
    expect(screen.getByText('Hakone')).toBeTruthy();
    expect(api.activitesRecues).toEqual([
      [
        'groupe-1',
        {
          titre: 'Onsen',
          date: '2027-04-05',
          heure: '17:00',
          lieu: 'Hakone',
          position: null,
          description: null,
        },
      ],
    ]);
  });

  it('exige le titre, la date et l’heure avant d’envoyer', async () => {
    await renderRouter(routes, { initialUrl: '/nouvelle-activite/groupe-1' });
    await fireEvent.changeText(await screen.findByLabelText('Date'), '31/02/2027');
    await fireEvent.changeText(screen.getByLabelText('Heure'), '25:00');
    await fireEvent.press(screen.getByText('Ajouter au calendrier'));
    expect(await screen.findByText('Donne un titre à l’activité')).toBeTruthy();
    expect(screen.getByText('Date au format JJ/MM/AAAA')).toBeTruthy();
    expect(screen.getByText('Heure au format HH:MM')).toBeTruthy();
    expect(api.activitesRecues).toEqual([]);
  });

  it('refuse une date hors des années 2000 à 2100', async () => {
    await renderRouter(routes, { initialUrl: '/nouvelle-activite/groupe-1' });
    await fireEvent.changeText(await screen.findByLabelText('Titre'), 'Bar');
    await fireEvent.changeText(screen.getByLabelText('Date'), '01/01/0000');
    await fireEvent.changeText(screen.getByLabelText('Heure'), '21:00');
    await fireEvent.press(screen.getByText('Ajouter au calendrier'));
    expect(await screen.findByText('Date entre 2000 et 2100')).toBeTruthy();
    expect(api.activitesRecues).toEqual([]);
  });

  it('crée une activité à partir d’une proposition, préremplie avec son titre, son lieu et sa description', async () => {
    api.propositions.set('groupe-1', [
      {
        id: 'p-1',
        titre: 'Randonnée',
        description: 'Départ tôt',
        lieu: 'Mont Takao',
        position: null,
        auteur: { utilisateurId: SAM, pseudo: 'sam' },
        creeLe: '2026-12-01T10:00:00.000Z',
        peutSupprimer: false,
      },
    ]);
    await renderRouter(routes, { initialUrl: '/groupes/groupe-1/agenda' });
    await fireEvent.press(await screen.findByText('Ajouter au calendrier'));
    expect((await screen.findByLabelText('Titre')).props.value).toBe('Randonnée');
    expect(screen.getByLabelText('Lieu (facultatif)').props.value).toBe('Mont Takao');
    await fireEvent.changeText(screen.getByLabelText('Date'), '06/04/2027');
    await fireEvent.changeText(screen.getByLabelText('Heure'), '7:30');
    await fireEvent.press(screen.getByText('Ajouter au calendrier'));
    await waitFor(() => {
      expect(api.activitesRecues).toEqual([
        [
          'groupe-1',
          {
            titre: 'Randonnée',
            date: '2027-04-06',
            heure: '07:30',
            lieu: 'Mont Takao',
            position: null,
            description: 'Départ tôt',
          },
        ],
      ]);
    });
  });

  it('affiche l’erreur de l’API sans quitter le formulaire', async () => {
    api.membres.delete('groupe-1');
    await renderRouter(routes, { initialUrl: '/nouvelle-activite/groupe-1' });
    await fireEvent.changeText(await screen.findByLabelText('Titre'), 'Bar');
    await fireEvent.changeText(screen.getByLabelText('Date'), '05/04/2027');
    await fireEvent.changeText(screen.getByLabelText('Heure'), '21:00');
    await fireEvent.press(screen.getByText('Ajouter au calendrier'));
    expect(await screen.findByText('Tu n’as pas accès à ce groupe.')).toBeTruthy();
  });

  describe('retrait d’une activité', () => {
    const activite = (id: string, titre: string, peutSupprimer: boolean) => ({
      id,
      titre,
      date: '2027-04-03',
      heure: '10:00',
      lieu: null,
      position: null,
      description: null,
      auteur: { utilisateurId: SAM, pseudo: 'sam' },
      creeLe: '2026-12-01T10:00:00.000Z',
      peutSupprimer,
      peutModifier: peutSupprimer,
    });

    it('demande une confirmation, puis retire l’activité du calendrier', async () => {
      api.activites.set('groupe-1', [activite('a-1', 'Musée Ghibli', true)]);
      await ouvrirCalendrier();
      await fireEvent.press(await screen.findByRole('button', { name: /^Retirer/ }));
      expect(screen.getByText('Retirer cette activité ?')).toBeTruthy();
      expect(api.activitesSupprimees).toEqual([]);

      await fireEvent.press(screen.getByText('Annuler'));
      expect(screen.queryByText('Retirer cette activité ?')).toBeNull();
      expect(api.activitesSupprimees).toEqual([]);

      await fireEvent.press(screen.getByRole('button', { name: /^Retirer/ }));
      await confirmer('Retirer');
      expect(await screen.findByText('Calendrier vide')).toBeTruthy();
      expect(api.activitesSupprimees).toEqual([['groupe-1', 'a-1']]);
    });

    it('ne propose le retrait qu’à qui en a le droit', async () => {
      api.activites.set('groupe-1', [activite('a-1', 'Izakaya', false)]);
      await ouvrirCalendrier();
      expect(await screen.findByText('Izakaya')).toBeTruthy();
      expect(screen.queryByRole('button', { name: /^Retirer/ })).toBeNull();
    });

    it('relit le calendrier si l’activité a déjà été retirée', async () => {
      api.activites.set('groupe-1', [activite('a-1', 'Onsen', true)]);
      await ouvrirCalendrier();
      await fireEvent.press(await screen.findByRole('button', { name: /^Retirer/ }));
      api.activites.set('groupe-1', []);
      await confirmer('Retirer');
      expect(await screen.findByText('Calendrier vide')).toBeTruthy();
      await waitFor(() => {
        expect(api.activitesSupprimees).toEqual([]);
      });
    });

    it('affiche le refus si le droit de retrait a été perdu', async () => {
      api.activites.set('groupe-1', [activite('a-1', 'Onsen', true)]);
      await ouvrirCalendrier();
      await fireEvent.press(await screen.findByRole('button', { name: /^Retirer/ }));
      api.activites.set('groupe-1', [activite('a-1', 'Onsen', false)]);
      await confirmer('Retirer');
      expect(
        await screen.findByText('Seul l’auteur de l’activité ou l’administrateur peut la retirer.'),
      ).toBeTruthy();
      expect(screen.getByText('Onsen')).toBeTruthy();
      expect(api.activitesSupprimees).toEqual([]);
    });
  });

  describe('modification d’une activité', () => {
    const activite = (peutModifier: boolean) => ({
      id: 'a-1',
      titre: 'Musée Ghibli',
      date: '2027-04-03',
      heure: '10:00',
      lieu: 'Mitaka',
      position: null,
      description: 'Billets achetés',
      auteur: { utilisateurId: SAM, pseudo: 'sam' },
      creeLe: '2026-12-01T10:00:00.000Z',
      peutSupprimer: peutModifier,
      peutModifier,
    });

    it('ouvre le formulaire prérempli, puis affiche l’activité modifiée à sa nouvelle date', async () => {
      api.activites.set('groupe-1', [activite(true)]);
      await ouvrirCalendrier();
      await fireEvent.press(await screen.findByRole('button', { name: 'Modifier Musée Ghibli' }));
      expect(await screen.findByText('Modifier l’activité')).toBeTruthy();
      expect(screen.getByLabelText('Titre').props.value).toBe('Musée Ghibli');
      expect(screen.getByLabelText('Date').props.value).toBe('3 avr. 2027');
      expect(screen.getByLabelText('Heure').props.value).toBe('10:00');
      expect(screen.getByLabelText('Lieu (facultatif)').props.value).toBe('Mitaka');

      await fireEvent.changeText(screen.getByLabelText('Titre'), 'Musée national');
      await fireEvent.changeText(screen.getByLabelText('Date'), '4/4/2027');
      await fireEvent.changeText(screen.getByLabelText('Heure'), '15h30');
      await fireEvent.changeText(screen.getByLabelText('Lieu (facultatif)'), 'Ueno');
      await fireEvent.press(screen.getByText('Enregistrer les modifications'));

      expect(await screen.findByText('Musée national')).toBeTruthy();
      expect(screen.getByText('15:30')).toBeTruthy();
      expect(screen.getByText('dim. 4 avr.')).toBeTruthy();
      expect(screen.getByText('Ueno')).toBeTruthy();
      expect(screen.queryByText('Musée Ghibli')).toBeNull();
      expect(api.activitesModifiees).toEqual([
        [
          'groupe-1',
          'a-1',
          {
            titre: 'Musée national',
            date: '2027-04-04',
            heure: '15:30',
            lieu: 'Ueno',
            position: null,
            description: 'Billets achetés',
          },
        ],
      ]);
    });

    it('applique les règles de la création avant d’envoyer', async () => {
      api.activites.set('groupe-1', [activite(true)]);
      await renderRouter(routes, { initialUrl: '/modifier-activite/groupe-1/a-1' });
      await fireEvent.changeText(await screen.findByLabelText('Titre'), '  ');
      await fireEvent.changeText(screen.getByLabelText('Date'), '31/02/2027');
      await fireEvent.changeText(screen.getByLabelText('Heure'), '25:00');
      await fireEvent.press(screen.getByText('Enregistrer les modifications'));
      expect(await screen.findByText('Donne un titre à l’activité')).toBeTruthy();
      expect(screen.getByText('Date au format JJ/MM/AAAA')).toBeTruthy();
      expect(screen.getByText('Heure au format HH:MM')).toBeTruthy();
      expect(api.activitesModifiees).toEqual([]);
    });

    it('ne propose la modification qu’à qui en a le droit', async () => {
      api.activites.set('groupe-1', [activite(false)]);
      await ouvrirCalendrier();
      expect(await screen.findByText('Musée Ghibli')).toBeTruthy();
      expect(screen.queryByRole('button', { name: /^Modifier/ })).toBeNull();
    });

    it('affiche le refus de l’API sans quitter le formulaire', async () => {
      api.activites.set('groupe-1', [activite(true)]);
      await renderRouter(routes, { initialUrl: '/modifier-activite/groupe-1/a-1' });
      await screen.findByLabelText('Titre');
      api.activites.set('groupe-1', [activite(false)]);
      await fireEvent.press(screen.getByText('Enregistrer les modifications'));
      expect(
        await screen.findByText(
          'Seul l’auteur de l’activité ou l’administrateur peut la modifier.',
        ),
      ).toBeTruthy();
      expect(api.activitesModifiees).toEqual([]);
    });

    it('signale une activité qui n’est plus au calendrier', async () => {
      await renderRouter(routes, { initialUrl: '/modifier-activite/groupe-1/a-9' });
      expect(await screen.findByText('Activité introuvable')).toBeTruthy();
    });
  });
});
