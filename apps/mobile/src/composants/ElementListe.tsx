import type { ReactNode } from 'react';
import { Pressable, View } from 'react-native';

import { theme } from '../theme';
import { Texte } from './Texte';

const HAUTEURS = {
  membre: theme.tailles.ligneMembre,
  participant: theme.tailles.ligneParticipant,
  /** Ligne à cocher d'un formulaire, élément d'une liste. */
  simple: theme.tailles.ligneProfil,
  /** Solde d'un membre. */
  total: theme.tailles.ligneTotal,
  depense: theme.tailles.ligneDepense,
  activite: theme.tailles.ligneActivite,
  /** Lieu et trajet de la carte. */
  lieu: theme.tailles.ligneCarte,
  trajet: theme.tailles.ligneTrajet,
};

export interface ElementListeProps {
  titre: string;
  sousTitre?: string;
  /** Élément à gauche, par exemple un Avatar. */
  gauche?: ReactNode;
  /** Élément à droite, par exemple un montant. */
  droite?: ReactNode;
  onPress?: () => void;
  /** Ligne à cocher : annoncée comme case à cocher, dans cet état. */
  coche?: boolean;
  hauteur?: keyof typeof HAUTEURS;
  /** Côté du trait de séparation : en haut par défaut. */
  trait?: 'haut' | 'bas';
}

/** Ligne de liste : titre, sous-titre, éléments à gauche et à droite, trait fin. */
export function ElementListe({
  titre,
  sousTitre,
  gauche,
  droite,
  onPress,
  coche,
  hauteur = 'simple',
  trait = 'haut',
}: ElementListeProps) {
  const style = {
    minHeight: HAUTEURS[hauteur],
    paddingVertical: sousTitre ? theme.espacements.e4 : 0,
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: theme.espacements.e12,
    borderTopWidth: trait === 'haut' ? theme.tailles.traitFin : 0,
    borderBottomWidth: trait === 'bas' ? theme.tailles.traitFin : 0,
    borderColor: theme.couleurs.trait,
  };
  const contenu = (
    <>
      {gauche}
      <View style={{ flex: 1 }}>
        <Texte variante="corpsFort">{titre}</Texte>
        {sousTitre ? (
          <Texte variante="detail" couleur="texteSecondaire">
            {sousTitre}
          </Texte>
        ) : null}
      </View>
      {droite}
    </>
  );
  // Ligne inerte : une simple vue, dont les boutons restent atteignables au lecteur d'écran.
  if (!onPress) return <View style={style}>{contenu}</View>;
  return (
    <Pressable
      accessibilityRole={coche === undefined ? 'button' : 'checkbox'}
      accessibilityState={coche === undefined ? undefined : { checked: coche }}
      onPress={onPress}
      style={({ pressed }) => [style, { opacity: pressed ? theme.opacites.appui : 1 }]}
    >
      {contenu}
    </Pressable>
  );
}
