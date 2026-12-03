import { describe, expect, it, jest } from '@jest/globals';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';
import * as ReactNative from 'react-native';

import { couleursClaires, couleursSombres } from '../theme';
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
  initiales,
} from '.';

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
    ['Camille Martin', 'CM'],
    ['jean-baptiste', 'JB'],
    ['  Élodie  ', 'É'],
    ['', '?'],
  ])('initiales(%j) vaut %j', (nom, attendu) => {
    expect(initiales(nom)).toBe(attendu);
  });

  it('affiche les initiales et annonce le nom', async () => {
    await render(<Avatar nom="Camille Martin" />);

    expect(screen.getByText('CM')).toBeTruthy();
    expect(screen.getByLabelText('Camille Martin')).toBeTruthy();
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
  it('suit le mode sombre du téléphone', async () => {
    const espion = jest.spyOn(ReactNative, 'useColorScheme');

    espion.mockReturnValue('light');
    await render(<Texte>Clair</Texte>);
    expect(StyleSheet.flatten(screen.getByText('Clair').props.style)).toMatchObject({
      color: couleursClaires.texte,
    });

    espion.mockReturnValue('dark');
    await render(<Texte>Sombre</Texte>);
    expect(StyleSheet.flatten(screen.getByText('Sombre').props.style)).toMatchObject({
      color: couleursSombres.texte,
    });

    espion.mockRestore();
  });
});
