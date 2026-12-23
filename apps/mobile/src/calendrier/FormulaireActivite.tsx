import {
  type CreationActivite,
  DESCRIPTION_ACTIVITE_MAX,
  type Position,
  schemaCreationActivite,
  TITRE_ACTIVITE_MAX,
} from '@allonzy/shared';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { ErreurClientApi } from '../api';
import { ChampLieu, type LieuSaisi } from '../carte/ChampLieu';
import { Bouton, ChampSaisie, Ecran, EnTeteFormulaire, Texte } from '../composants';
import { DATE_SAISIE_MAX, jourLong, versHeure, versJour } from '../dates';
import { theme } from '../theme';

type Champ = keyof CreationActivite;
type Erreurs = Partial<Record<Champ | 'general', string>>;

const MESSAGE_DATE = 'Date au format JJ/MM/AAAA';
const MESSAGE_HEURE = 'Heure au format HH:MM';

/**
 * Champs de départ : ceux d'une proposition d'activité (T05.1) pour l'ajouter au calendrier, ou
 * ceux d'une activité à modifier (T08.3), avec son jour (AAAA-MM-JJ) et son heure.
 */
export interface ActiviteInitiale {
  titre: string;
  date?: string;
  heure?: string;
  lieu: string | null;
  position: Position | null;
  description: string | null;
}

export interface FormulaireActiviteProps {
  groupeId: string;
  /** Envoie l'activité validée à l'API ; une erreur levée s'affiche sous le formulaire. */
  envoyer: (activite: CreationActivite) => Promise<unknown>;
  /** Proposition reprise ou activité modifiée : champs préremplis, modifiables. */
  initiale?: ActiviteInitiale;
  /** Titre de l'écran ; « Nouvelle activité » par défaut. */
  titreEcran?: string;
  /** Libellé du bouton d'envoi ; « Ajouter au calendrier » par défaut. */
  libelleBouton?: string;
}

/**
 * Formulaire d'une activité du calendrier commun (T08.1) : titre, date (JJ/MM/AAAA) et heure
 * (HH:MM) obligatoires, lieu et description facultatifs. Sert aussi à la
 * modification (T08.3). Revient à l'écran précédent une fois enregistrée.
 */
export function FormulaireActivite({
  groupeId,
  envoyer,
  initiale,
  titreEcran = 'Nouvelle activité',
  libelleBouton = 'Ajouter au calendrier',
}: FormulaireActiviteProps) {
  const router = useRouter();
  const [titre, setTitre] = useState(initiale?.titre ?? '');
  const [date, setDate] = useState(initiale?.date ? jourLong(initiale.date) : '');
  const [heure, setHeure] = useState(initiale?.heure ?? '');
  const [lieuSaisi, setLieuSaisi] = useState<LieuSaisi>({
    lieu: initiale?.lieu ?? '',
    position: initiale?.position ?? null,
  });
  const [description, setDescription] = useState(initiale?.description ?? '');
  const [erreurs, setErreurs] = useState<Erreurs>({});
  const [envoi, setEnvoi] = useState(false);

  async function valider() {
    const resultat = schemaCreationActivite.safeParse({
      titre,
      date: versJour(date) ?? '',
      heure: versHeure(heure) ?? '',
      ...lieuSaisi,
      description,
    });
    if (!resultat.success) {
      const parChamp: Erreurs = {};
      for (const probleme of resultat.error.issues) {
        const champ = probleme.path[0] as Champ;
        // Messages de format de Zod (en anglais) remplacés par les nôtres.
        if (champ === 'date')
          parChamp.date ??= probleme.code === 'custom' ? probleme.message : MESSAGE_DATE;
        else if (champ === 'heure') parChamp.heure ??= MESSAGE_HEURE;
        else parChamp[champ] ??= probleme.message;
      }
      setErreurs(parChamp);
      return;
    }
    setErreurs({});
    setEnvoi(true);
    try {
      await envoyer(resultat.data);
      router.back();
    } catch (err) {
      setErreurs({
        general:
          err instanceof ErreurClientApi ? err.message : 'Une erreur est survenue. Réessaie.',
      });
      setEnvoi(false);
    }
  }

  return (
    <Ecran ecart="e14">
      <EnTeteFormulaire
        titre={titreEcran}
        retour="Retour à l’agenda"
        onRetour={() => {
          router.back();
        }}
      />
      <ChampSaisie
        libelle="Titre"
        value={titre}
        onChangeText={setTitre}
        placeholder="Randonnée, musée, restaurant…"
        erreur={erreurs.titre}
        maxLength={TITRE_ACTIVITE_MAX}
      />
      <View style={{ flexDirection: 'row', gap: theme.espacements.e10 }}>
        <ChampSaisie
          libelle="Date"
          value={date}
          onChangeText={setDate}
          placeholder="JJ/MM/AAAA"
          erreur={erreurs.date}
          keyboardType="numbers-and-punctuation"
          maxLength={DATE_SAISIE_MAX}
          style={{ flex: 1 }}
        />
        <ChampSaisie
          libelle="Heure"
          value={heure}
          onChangeText={setHeure}
          placeholder="HH:MM"
          erreur={erreurs.heure}
          keyboardType="numbers-and-punctuation"
          maxLength={5}
          style={{ flex: 1 }}
        />
      </View>
      <ChampLieu
        groupeId={groupeId}
        valeur={lieuSaisi}
        onChange={setLieuSaisi}
        erreur={erreurs.lieu ?? erreurs.position}
      />
      <ChampSaisie
        libelle="Description (facultative)"
        value={description}
        onChangeText={setDescription}
        erreur={erreurs.description}
        maxLength={DESCRIPTION_ACTIVITE_MAX}
        multiline
      />
      {erreurs.general ? (
        <Texte couleur="erreur" accessibilityRole="alert">
          {erreurs.general}
        </Texte>
      ) : null}
      <Bouton
        libelle={libelleBouton}
        taille="grand"
        chargement={envoi}
        style={{ marginTop: 'auto' }}
        onPress={() => {
          void valider();
        }}
      />
    </Ecran>
  );
}
