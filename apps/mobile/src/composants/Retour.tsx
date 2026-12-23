import { Pressable, View } from 'react-native';

import { theme } from '../theme';
import type { NomCouleur } from '../theme';
import { BoutonRond } from './Bouton';
import { Icone } from './Icone';
import { Texte } from './Texte';

export interface RetourProps {
  /** Écran où l'on revient, ex. « Mes groupes ». */
  libelle: string;
  onPress: () => void;
  fond?: NomCouleur;
}

/** Pastille de retour en haut à gauche : chevron et nom de l'écran précédent. */
export function Retour({ libelle, onPress, fond = 'pierre' }: RetourProps) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={libelle}
      accessibilityHint="Revient à l’écran précédent"
      onPress={onPress}
      style={({ pressed }) => ({
        alignSelf: 'flex-start',
        minHeight: theme.tailles.zoneTactile,
        paddingLeft: theme.espacements.e10,
        paddingRight: theme.espacements.e16,
        borderRadius: theme.rayons.bouton,
        backgroundColor: theme.couleurs[fond],
        flexDirection: 'row',
        alignItems: 'center',
        gap: theme.espacements.e6,
        opacity: pressed ? theme.opacites.appui : 1,
      })}
    >
      <Icone nom="retour" taille="moyenne" />
      <Texte variante="texteMoyen">{libelle}</Texte>
    </Pressable>
  );
}

export interface EnTeteFormulaireProps {
  titre: string;
  /** Annonce du bouton rond, ex. « Retour aux dépenses ». */
  retour: string;
  onRetour: () => void;
}

/** En-tête d'un formulaire : bouton de retour rond et titre sur la même ligne. */
export function EnTeteFormulaire({ titre, retour, onRetour }: EnTeteFormulaireProps) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.espacements.e12 }}>
      <BoutonRond icone="retour" annonce={retour} onPress={onRetour} tailleIcone="normale" />
      <Texte variante="titreFormulaire" accessibilityRole="header" style={{ flex: 1 }}>
        {titre}
      </Texte>
    </View>
  );
}

export interface EnTetePageProps {
  titre: string;
  /** Petite ligne en capitales au-dessus du titre : le nom du groupe. */
  surtitre?: string;
}

/** Grand titre d'une page, sous le nom du groupe. */
export function EnTetePage({ titre, surtitre }: EnTetePageProps) {
  return (
    <View>
      {surtitre === undefined ? null : (
        <Texte variante="etiquette" couleur="texteSecondaire" numberOfLines={1}>
          {surtitre}
        </Texte>
      )}
      <Texte variante="titrePage" accessibilityRole="header">
        {titre}
      </Texte>
    </View>
  );
}
