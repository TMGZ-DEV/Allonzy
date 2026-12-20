import { View } from 'react-native';

import { Bouton, Texte } from '../composants';
import { useTheme } from '../theme';

export interface ConfirmationRetraitProps {
  /** La suppression part : « Oui, supprimer » attend la réponse. */
  enCours: boolean;
  /** Refus de l'API ou réseau coupé, affiché à la place de la question. */
  erreur?: string;
  onConfirmer: () => void;
  onAnnuler: () => void;
}

/**
 * Confirmation sous un message de l'utilisateur (T03.3), ouverte par un appui long sur sa bulle :
 * le retrait est définitif et vaut pour tout le groupe. Mêmes libellés que pour une dépense.
 */
export function ConfirmationRetrait({
  enCours,
  erreur,
  onConfirmer,
  onAnnuler,
}: ConfirmationRetraitProps) {
  const theme = useTheme();
  return (
    <View style={{ alignItems: 'flex-end', gap: theme.espacements.s }}>
      {erreur ? (
        <Texte couleur="erreur" accessibilityRole="alert">
          {erreur}
        </Texte>
      ) : (
        <>
          <Texte variante="corpsFort">Supprimer ce message ?</Texte>
          <Texte variante="legende" couleur="texteSecondaire">
            Il disparaîtra pour tout le groupe.
          </Texte>
        </>
      )}
      <View style={{ flexDirection: 'row', gap: theme.espacements.s }}>
        <Bouton libelle="Annuler" variante="contour" onPress={onAnnuler} />
        <Bouton libelle="Oui, supprimer" chargement={enCours} onPress={onConfirmer} />
      </View>
    </View>
  );
}
