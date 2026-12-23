import type { Position } from '@allonzy/shared';
import { useState } from 'react';
import { Linking, Pressable } from 'react-native';

import { Feuille, Icone, Menu, Texte } from '../composants';
import { useGroupe } from '../donnees';
import { theme } from '../theme';
import { lienGoogleMaps, lienWaze } from './liens';

export interface LienLieuProps {
  groupeId: string;
  lieu: string;
  position: Position | null;
}

/** Lieu d'une proposition ou d'une activité (US21) : le toucher propose Google Maps ou Waze. */
export function LienLieu({ groupeId, lieu, position }: LienLieuProps) {
  const paysCode = useGroupe(groupeId)?.paysCode;
  const [choix, setChoix] = useState(false);
  const [echec, setEchec] = useState(false);

  function ouvrir(url: string) {
    setEchec(false);
    Linking.openURL(url).then(
      () => {
        setChoix(false);
      },
      () => {
        setEchec(true);
      },
    );
  }

  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Ouvrir ${lieu} dans une application de navigation`}
        hitSlop={theme.espacements.e6}
        onPress={() => {
          setEchec(false);
          setChoix(true);
        }}
        style={({ pressed }) => ({
          minHeight: theme.tailles.lienDiscret,
          alignSelf: 'flex-start',
          flexDirection: 'row',
          alignItems: 'center',
          gap: theme.espacements.e4,
          opacity: pressed ? theme.opacites.appui : 1,
        })}
      >
        <Icone nom="epingle" taille="petite" trait={2.5} />
        <Texte variante="detailFort" style={{ flexShrink: 1, textDecorationLine: 'underline' }}>
          {lieu}
        </Texte>
      </Pressable>
      <Feuille
        visible={choix}
        onFermer={() => {
          setChoix(false);
        }}
        titre="Ouvrir ce lieu dans"
      >
        <Menu
          entrees={[
            {
              libelle: 'Google Maps',
              onPress: () => {
                ouvrir(lienGoogleMaps({ lieu, position, paysCode }));
              },
            },
            {
              libelle: 'Waze',
              onPress: () => {
                ouvrir(lienWaze({ lieu, position, paysCode }));
              },
            },
          ]}
        />
        {echec ? (
          <Texte couleur="erreur" accessibilityRole="alert">
            Impossible d’ouvrir ce lieu. Réessaie.
          </Texte>
        ) : null}
      </Feuille>
    </>
  );
}
