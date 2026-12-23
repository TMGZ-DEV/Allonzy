import { describe, expect, it, jest } from '@jest/globals';
import { fireEvent, render, screen } from '@testing-library/react-native';
import * as ReactNative from 'react-native';
import { StyleSheet } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { theme } from '../theme';
import {
  Avatar,
  Bouton,
  Carte,
  ChampSaisie,
  Chargement,
  ElementListe,
  EtatErreur,
  EtatVide,
  Texte,
  Choix,
  Confirmation,
  initiale,
  PileAvatars,
} from '.';

/** Écran sans encoche, pour les composants qui lisent la zone sûre. */
const METRIQUES = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};

describe('Bouton', () => {
  it('appelle onPress quand il est actif', async () => {
    const onPress = jest.fn();
    await render(<Bouton libelle="Valider" onPress={onPress} />);

    await fireEvent.press(screen.getByRole('button', { name: 'Valider' }));

    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it("n'appelle pas onPress quand il est désactivé ou en chargement", async () => {
    const onPress = jest.fn();
    await render(
      <>
        <Bouton libelle="Inactif" desactive onPress={onPress} />
        <Bouton libelle="Envoi" chargement onPress={onPress} />
      </>,
    );

    await fireEvent.press(screen.getByRole('button', { name: 'Inactif' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Envoi' }));

    expect(onPress).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Inactif' })).toBeDisabled();
  });
});

describe('ChampSaisie', () => {
  it('affiche le libellé, transmet la saisie et montre l’erreur', async () => {
    const onChangeText = jest.fn();
    await render(
      <ChampSaisie libelle="Montant" erreur="Montant invalide" onChangeText={onChangeText} />,
    );

    await fireEvent.changeText(screen.getByLabelText('Montant'), '12');

    expect(onChangeText).toHaveBeenCalledWith('12');
    expect(screen.getByText('Montant invalide')).toBeTruthy();
  });
});

describe('Avatar', () => {
  it.each([
    ['Camille Martin', 'C'],
    ['jean-baptiste', 'J'],
    ['  élodie  ', 'É'],
    ['', '?'],
  ])('initiale(%j) vaut %j', (nom, attendu) => {
    expect(initiale(nom)).toBe(attendu);
  });

  it('affiche l’initiale et annonce le nom ; « Toi » pour l’utilisateur', async () => {
    await render(
      <>
        <Avatar nom="Camille" couleur="jaune" moi={false} />
        <Avatar nom="lea" couleur="rose" moi />
      </>,
    );

    expect(screen.getByText('C')).toBeTruthy();
    expect(screen.getByLabelText('Camille')).toBeTruthy();
    expect(screen.getByText('Toi')).toBeTruthy();
    expect(screen.queryByText('L')).toBeNull();
  });

  it('empile les avatars, l’utilisateur en dernier, et résume au-delà de cinq', async () => {
    const membre = (nom: string, moi = false) => ({ nom, couleur: 'jaune' as const, moi });
    const noms = () =>
      screen.getAllByText(/^(Toi|[A-Z]|\+\d+)$/).map((t) => t.props.children as string);
    const { rerender } = await render(
      <PileAvatars fond="fond" membres={[membre('lea', true), membre('sam'), membre('tom')]} />,
    );
    expect(noms()).toEqual(['S', 'T', 'Toi']);
    expect(screen.getByLabelText('3 membres')).toBeTruthy();

    await rerender(
      <PileAvatars
        fond="fond"
        membres={[membre('lea', true), ...['a', 'b', 'c', 'd', 'e', 'f'].map((n) => membre(n))]}
      />,
    );
    expect(noms()).toEqual(['A', 'B', 'C', 'Toi', '+3']);
    expect(screen.getByLabelText('7 membres')).toBeTruthy();
  });
});

describe('Choix', () => {
  it('annonce la valeur choisie et transmet la nouvelle', async () => {
    const onChange = jest.fn();
    await render(
      <Choix
        libelle="Payé par"
        options={[
          { valeur: 'a', libelle: 'Léa' },
          { valeur: 'b', libelle: 'Hugo' },
        ]}
        valeur="a"
        onChange={onChange}
        erreur="Choisis qui a payé"
      />,
    );

    expect(screen.getByRole('radio', { name: 'Léa', checked: true })).toBeTruthy();
    await fireEvent.press(screen.getByRole('radio', { name: 'Hugo', checked: false }));
    expect(onChange).toHaveBeenCalledWith('b');
    expect(screen.getByText('Choisis qui a payé')).toBeTruthy();
  });
});

describe('Confirmation', () => {
  it('reste ouverte avec l’erreur si l’action échoue, se ferme quand elle réussit', async () => {
    const onFermer = jest.fn();
    const action = jest
      .fn<() => Promise<void>>()
      .mockRejectedValueOnce(new Error('panne'))
      .mockResolvedValueOnce();
    await render(
      <SafeAreaProvider initialMetrics={METRIQUES}>
        <Confirmation
          visible
          onFermer={onFermer}
          question="Supprimer ?"
          consequence="C’est définitif."
          action={action}
        />
      </SafeAreaProvider>,
    );

    await fireEvent.press(screen.getByRole('button', { name: 'Supprimer' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Une erreur est survenue. Réessaie.',
    );
    expect(onFermer).not.toHaveBeenCalled();

    await fireEvent.press(screen.getByRole('button', { name: 'Supprimer' }));
    expect(onFermer).toHaveBeenCalledTimes(1);
  });
});

describe('Carte et ElementListe', () => {
  it('affichent leur contenu et ElementListe réagit à l’appui', async () => {
    const onPress = jest.fn();
    await render(
      <Carte>
        <ElementListe titre="Camille" sousTitre="Membre" onPress={onPress} />
      </Carte>,
    );

    await fireEvent.press(screen.getByText('Camille'));

    expect(screen.getByText('Membre')).toBeTruthy();
    expect(onPress).toHaveBeenCalledTimes(1);
  });
});

describe('États', () => {
  it('EtatVide propose son action', async () => {
    const onPress = jest.fn();
    await render(<EtatVide titre="Aucune dépense" action={{ libelle: 'Ajouter', onPress }} />);

    await fireEvent.press(screen.getByRole('button', { name: 'Ajouter' }));

    expect(screen.getByText('Aucune dépense')).toBeTruthy();
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('Chargement affiche son message', async () => {
    await render(<Chargement message="Patience" />);

    expect(screen.getByText('Patience')).toBeTruthy();
  });

  it('EtatErreur affiche le message et relance', async () => {
    const onReessayer = jest.fn();
    await render(<EtatErreur message="Hors ligne" onReessayer={onReessayer} />);

    await fireEvent.press(screen.getByRole('button', { name: 'Réessayer' }));

    expect(screen.getByText('Hors ligne')).toBeTruthy();
    expect(onReessayer).toHaveBeenCalledTimes(1);
  });
});

describe('Thème', () => {
  it('reste clair quand le téléphone est en mode sombre', async () => {
    const espion = jest.spyOn(ReactNative, 'useColorScheme').mockReturnValue('dark');
    await render(<Texte>Bonjour</Texte>);
    expect(StyleSheet.flatten(screen.getByText('Bonjour').props.style)).toMatchObject({
      color: theme.couleurs.encre,
    });
    espion.mockRestore();
  });
});
