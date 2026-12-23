import type { ReactNode } from 'react';
import { ActivityIndicator, View } from 'react-native';

import { theme } from '../theme';
import { Bouton } from './Bouton';
import { Texte } from './Texte';

/** Conteneur centré commun aux trois états d'un écran ou d'une section. */
function BlocCentre({ children }: { children: ReactNode }) {
  return (
    <View
      style={{
        alignItems: 'center',
        justifyContent: 'center',
        gap: theme.espacements.e12,
        padding: theme.espacements.e24,
      }}
    >
      {children}
    </View>
  );
}

export interface EtatVideProps {
  titre: string;
  message?: string;
  action?: { libelle: string; onPress: () => void };
}

/** Rien à afficher : un titre, une explication et, si utile, l'action qui remplit la liste. */
export function EtatVide({ titre, message, action }: EtatVideProps) {
  return (
    <BlocCentre>
      <Texte variante="titreActivite" style={{ textAlign: 'center' }}>
        {titre}
      </Texte>
      {message ? (
        <Texte couleur="texteSecondaire" style={{ textAlign: 'center' }}>
          {message}
        </Texte>
      ) : null}
      {action ? <Bouton libelle={action.libelle} onPress={action.onPress} /> : null}
    </BlocCentre>
  );
}

export interface ChargementProps {
  message?: string;
}

/** Chargement en cours. */
export function Chargement({ message = 'Chargement…' }: ChargementProps) {
  return (
    <BlocCentre>
      <ActivityIndicator size="large" color={theme.couleurs.encre} accessibilityLabel={message} />
      <Texte couleur="texteSecondaire">{message}</Texte>
    </BlocCentre>
  );
}

export interface EtatErreurProps {
  message: string;
  onReessayer?: () => void;
}

/** Erreur : message lisible et bouton « Réessayer » si l'action peut être relancée. */
export function EtatErreur({ message, onReessayer }: EtatErreurProps) {
  return (
    <BlocCentre>
      <Texte
        couleur="erreur"
        accessibilityRole="alert"
        accessibilityLiveRegion="polite"
        style={{ textAlign: 'center' }}
      >
        {message}
      </Texte>
      {onReessayer ? <Bouton libelle="Réessayer" variante="neutre" onPress={onReessayer} /> : null}
    </BlocCentre>
  );
}
