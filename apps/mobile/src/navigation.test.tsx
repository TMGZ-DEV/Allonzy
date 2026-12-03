import { describe, expect, it } from '@jest/globals';
import { fireEvent, renderRouter, screen } from 'expo-router/testing-library';
import path from 'node:path';

// Les vraies routes de src/app, avec la session simulée (non connectée au départ).
const routes = path.join(__dirname, 'app');

async function seConnecter() {
  await renderRouter(routes, { initialUrl: '/' });
  await fireEvent.press(await screen.findByText('Se connecter'));
  await screen.findByText('Mes groupes');
}

describe('Navigation', () => {
  it('renvoie à la connexion sans session, avec le nom et la version', async () => {
    await renderRouter(routes, { initialUrl: '/' });

    expect(await screen.findByText('Connexion')).toBeTruthy();
    expect(screen).toHavePathname('/connexion');
    expect(screen.getByText('Allonzy 0.1.0')).toBeTruthy();
  });

  it('protège aussi les écrans profonds du groupe', async () => {
    await renderRouter(routes, { initialUrl: '/groupes/exemple/depenses' });

    expect(await screen.findByText('Connexion')).toBeTruthy();
    expect(screen).toHavePathname('/connexion');
  });

  it('passe de la connexion à l’inscription et retour', async () => {
    await renderRouter(routes, { initialUrl: '/connexion' });

    await fireEvent.press(await screen.findByText('Créer un compte'));
    expect(await screen.findByText('Inscription')).toBeTruthy();
    expect(screen).toHavePathname('/inscription');

    await fireEvent.press(screen.getByText("J'ai déjà un compte"));
    expect(await screen.findByText('Connexion')).toBeTruthy();
  });

  it('mène à Mes groupes après connexion ou inscription', async () => {
    await seConnecter();
    expect(screen).toHavePathname('/');
  });

  it('mène aussi à Mes groupes après inscription', async () => {
    await renderRouter(routes, { initialUrl: '/inscription' });

    await fireEvent.press(await screen.findByText('Créer mon compte'));
    expect(await screen.findByText('Mes groupes')).toBeTruthy();
    expect(screen).toHavePathname('/');
  });

  it('ouvre un groupe sur l’onglet Accueil et montre les cinq onglets', async () => {
    await seConnecter();

    await fireEvent.press(screen.getByText("Ouvrir un groupe d'exemple"));
    expect(await screen.findByText('Le résumé du voyage apparaîtra ici.')).toBeTruthy();
    expect(screen).toHavePathname('/groupes/exemple');
    for (const onglet of ['Accueil', 'Dépenses', 'Messages', 'Agenda', 'Plus']) {
      expect(screen.getAllByText(onglet).length).toBeGreaterThan(0);
    }

    await fireEvent.press(screen.getByText('Agenda'));
    expect(await screen.findByText('Le calendrier commun apparaîtra ici.')).toBeTruthy();
    expect(screen).toHavePathname('/groupes/exemple/agenda');
  });

  it('ramène à Mes groupes depuis l’Accueil du groupe', async () => {
    await seConnecter();
    await fireEvent.press(screen.getByText("Ouvrir un groupe d'exemple"));

    await fireEvent.press(await screen.findByText('‹ Mes groupes'));
    expect(await screen.findByText('Aucun groupe')).toBeTruthy();
    expect(screen).toHavePathname('/');
  });

  it('déconnecte depuis le profil et revient à la connexion', async () => {
    await seConnecter();

    await fireEvent.press(screen.getByText('Mon profil'));
    await fireEvent.press(await screen.findByText('Se déconnecter'));
    expect(await screen.findByText('Connexion')).toBeTruthy();
    expect(screen).toHavePathname('/connexion');
  });
});
