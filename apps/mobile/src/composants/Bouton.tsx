import { ActivityIndicator, Pressable } from 'react-native';
import type { ViewStyle } from 'react-native';

import { theme } from '../theme';
import type { NomCouleur, VarianteTexte } from '../theme';
import { Icone, type NomIcone } from './Icone';
import { Texte } from './Texte';

/**
 * primaire : action principale, à l'encre ; contour : second choix, blanc cerné ; neutre : action
 * discrète, pierre ; clair : posé sur une carte de couleur ; danger : cerné de rouge ;
 * dangerPlein : confirmation d'une suppression.
 */
export type VarianteBouton = 'primaire' | 'contour' | 'neutre' | 'clair' | 'danger' | 'dangerPlein';

const VARIANTES: Record<
  VarianteBouton,
  { fond: NomCouleur; texte: NomCouleur; contour?: NomCouleur }
> = {
  primaire: { fond: 'encre', texte: 'blanc' },
  contour: { fond: 'blanc', texte: 'encre', contour: 'encre' },
  neutre: { fond: 'pierre', texte: 'encre' },
  clair: { fond: 'blanc', texte: 'encre' },
  danger: { fond: 'transparent', texte: 'erreur', contour: 'erreur' },
  dangerPlein: { fond: 'erreur', texte: 'blanc' },
};

const TAILLES = {
  petit: { hauteur: theme.tailles.zoneTactile, texte: 'bouton' },
  moyen: { hauteur: theme.tailles.boutonMoyen, texte: 'corpsFort' },
  grand: { hauteur: theme.tailles.boutonGrand, texte: 'boutonGrand' },
} as const satisfies Record<string, { hauteur: number; texte: VarianteTexte }>;

export interface BoutonProps {
  libelle: string;
  onPress: () => void;
  variante?: VarianteBouton;
  taille?: keyof typeof TAILLES;
  icone?: NomIcone;
  desactive?: boolean;
  chargement?: boolean;
  /** Annonce du lecteur d'écran, si le libellé ne suffit pas (ex. « Retirer Hugo »). */
  annonce?: string;
  /** Place du bouton dans sa ligne (`flex`, marge). */
  style?: ViewStyle;
}

export function Bouton({
  libelle,
  onPress,
  variante = 'primaire',
  taille = 'moyen',
  icone,
  desactive = false,
  chargement = false,
  annonce = libelle,
  style,
}: BoutonProps) {
  const { fond, texte, contour } = VARIANTES[variante];
  const inactif = desactive || chargement;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={annonce}
      accessibilityState={{ disabled: inactif, busy: chargement }}
      disabled={inactif}
      onPress={onPress}
      style={({ pressed }) => [
        {
          minHeight: TAILLES[taille].hauteur,
          paddingHorizontal: theme.espacements.e14,
          borderRadius: theme.rayons.bouton,
          backgroundColor: theme.couleurs[fond],
          borderWidth: contour ? theme.tailles.contour : 0,
          borderColor: contour ? theme.couleurs[contour] : undefined,
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'center',
          gap: theme.espacements.e8,
          opacity: desactive ? theme.opacites.desactive : pressed ? theme.opacites.appui : 1,
        },
        style,
      ]}
    >
      {chargement ? (
        <ActivityIndicator color={theme.couleurs[texte]} />
      ) : (
        <>
          {icone ? (
            <Icone
              nom={icone}
              couleur={texte}
              taille="moyenne"
              trait={icone === 'plus' ? 2.5 : 2}
            />
          ) : null}
          <Texte
            variante={TAILLES[taille].texte}
            couleur={texte}
            style={{ textAlign: 'center', flexShrink: 1 }}
          >
            {libelle}
          </Texte>
        </>
      )}
    </Pressable>
  );
}

export interface BoutonRondProps {
  icone: NomIcone;
  /** Libellé du lecteur d'écran : le bouton n'a pas de texte. */
  annonce: string;
  onPress: () => void;
  fond?: NomCouleur;
  couleur?: NomCouleur;
  tailleIcone?: 'normale' | 'moyenne';
  trait?: number;
  desactive?: boolean;
  /** Désactivé sans pâlir : le bouton « Envoyer » de la maquette reste noir sans texte saisi. */
  inerte?: boolean;
  chargement?: boolean;
}

/** Bouton rond de 44 pt à icône seule (retour, modifier, retirer, envoyer…). */
export function BoutonRond({
  icone,
  annonce,
  onPress,
  fond = 'pierre',
  couleur = 'encre',
  tailleIcone = 'moyenne',
  trait,
  desactive = false,
  inerte = false,
  chargement = false,
}: BoutonRondProps) {
  const inactif = desactive || inerte || chargement;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={annonce}
      accessibilityState={{ disabled: inactif, busy: chargement }}
      disabled={inactif}
      onPress={onPress}
      style={({ pressed }) => ({
        width: theme.tailles.zoneTactile,
        height: theme.tailles.zoneTactile,
        borderRadius: theme.rayons.rond,
        backgroundColor: theme.couleurs[fond],
        alignItems: 'center',
        justifyContent: 'center',
        opacity: desactive ? theme.opacites.desactive : pressed ? theme.opacites.appui : 1,
      })}
    >
      {chargement ? (
        <ActivityIndicator color={theme.couleurs[couleur]} />
      ) : (
        <Icone nom={icone} couleur={couleur} taille={tailleIcone} trait={trait} />
      )}
    </Pressable>
  );
}
