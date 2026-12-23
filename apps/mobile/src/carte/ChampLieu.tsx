import { LIEU_ACTIVITE_MAX, type Position } from '@allonzy/shared';
import { useState } from 'react';
import { Keyboard, View } from 'react-native';

import { Bouton, ChampSaisie } from '../composants';
import { theme } from '../theme';
import { SelecteurLieu } from './SelecteurLieu';

/** Lieu en cours de saisie : son texte et, s'il a été choisi sur la carte, son point. */
export interface LieuSaisi {
  lieu: string;
  position: Position | null;
}

export interface ChampLieuProps {
  groupeId: string;
  valeur: LieuSaisi;
  onChange: (valeur: LieuSaisi) => void;
  erreur?: string;
}

/**
 * Champ « Lieu » d'une proposition ou d'une activité (US21) : tapé à la main ou choisi sur la carte.
 * Changer le texte retire le point, pour ne jamais guider vers un autre endroit que celui écrit.
 */
export function ChampLieu({ groupeId, valeur, onChange, erreur }: ChampLieuProps) {
  const [selecteur, setSelecteur] = useState(false);
  return (
    <View style={{ gap: theme.espacements.e8 }}>
      <ChampSaisie
        libelle="Lieu (facultatif)"
        value={valeur.lieu}
        onChangeText={(lieu) => {
          onChange({ lieu, position: null });
        }}
        aide={valeur.position ? 'Point exact choisi sur la carte' : undefined}
        erreur={erreur}
        maxLength={LIEU_ACTIVITE_MAX}
      />
      <Bouton
        libelle="Choisir sur la carte"
        icone="epingle"
        variante="contour"
        taille="petit"
        onPress={() => {
          Keyboard.dismiss();
          setSelecteur(true);
        }}
      />
      {selecteur ? (
        <SelecteurLieu
          groupeId={groupeId}
          initial={valeur}
          onFermer={() => {
            setSelecteur(false);
          }}
          onChoisir={(choisi) => {
            onChange(choisi);
            setSelecteur(false);
          }}
        />
      ) : null}
    </View>
  );
}
