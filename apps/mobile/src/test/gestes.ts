// Gestes communs aux tests d'écran.
import { fireEvent, screen } from 'expo-router/testing-library';

/**
 * Touche le bouton d'une feuille de confirmation. Son libellé (« Supprimer ») est souvent aussi
 * celui du bouton qui l'a ouverte ; la feuille est dessinée après lui.
 */
export async function confirmer(libelle: string) {
  const bouton = screen.getAllByRole('button', { name: libelle }).at(-1);
  if (!bouton) throw new Error(`Aucun bouton « ${libelle} »`);
  await fireEvent.press(bouton);
}
