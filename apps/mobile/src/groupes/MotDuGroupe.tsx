import { MOT_GROUPE_MAX, schemaMotGroupe } from '@allonzy/shared';
import { useState } from 'react';
import { Pressable } from 'react-native';
import type { ViewStyle } from 'react-native';

import { Bouton, BoutonsFeuille, ChampSaisie, Feuille, Texte } from '../composants';
import { messageErreur, useChangerMot } from '../donnees';
import { theme } from '../theme';

export interface MotDuGroupeProps {
  groupeId: string;
  /** Mot affiché : celui du groupe, ou le mot par défaut. */
  mot: string;
  /** Mot choisi par le groupe, pour préremplir la saisie ; null s'il n'y en a pas. */
  choisi: string | null;
  style?: ViewStyle;
}

/** Mot manuscrit de l'accueil : le toucher ouvre une feuille où tout membre peut le changer. */
export function MotDuGroupe({ groupeId, mot, choisi, style }: MotDuGroupeProps) {
  const { mutateAsync: changer, isPending } = useChangerMot(groupeId);
  const [saisie, setSaisie] = useState<string | null>(null);
  const [erreur, setErreur] = useState<string>();

  const fermer = () => {
    setErreur(undefined);
    setSaisie(null);
  };

  async function enregistrer() {
    const lu = schemaMotGroupe.safeParse({ mot: saisie ?? '' });
    if (!lu.success) {
      setErreur(lu.error.issues[0]?.message);
      return;
    }
    setErreur(undefined);
    try {
      await changer(lu.data.mot);
      fermer();
    } catch (err) {
      setErreur(messageErreur(err));
    }
  }

  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Mot du groupe : ${mot}`}
        accessibilityHint="Change le mot du groupe"
        hitSlop={theme.espacements.e10}
        onPress={() => {
          setSaisie(choisi ?? '');
        }}
        style={[{ transform: [{ rotate: theme.rotations.mot }] }, style]}
      >
        <Texte variante="motAccueil" couleur="bleu" maxFontSizeMultiplier={1}>
          {mot}
        </Texte>
      </Pressable>
      <Feuille
        visible={saisie !== null}
        onFermer={fermer}
        bloquee={isPending}
        titre="Le mot du groupe"
      >
        <ChampSaisie
          libelle="Mot affiché sur l’accueil"
          value={saisie ?? ''}
          onChangeText={setSaisie}
          placeholder={mot}
          aide={`${String(MOT_GROUPE_MAX)} caractères au plus, visible par tout le groupe. Vide : le mot de départ revient.`}
          erreur={erreur}
          maxLength={MOT_GROUPE_MAX}
        />
        <BoutonsFeuille>
          <Bouton
            libelle="Annuler"
            variante="neutre"
            desactive={isPending}
            onPress={fermer}
            style={{ flex: 1 }}
          />
          <Bouton
            libelle="Enregistrer"
            chargement={isPending}
            onPress={() => {
              void enregistrer();
            }}
            style={{ flex: 1 }}
          />
        </BoutonsFeuille>
      </Feuille>
    </>
  );
}
