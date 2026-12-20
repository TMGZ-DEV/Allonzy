import {
  type CreationProposition,
  DESCRIPTION_PROPOSITION_MAX,
  LIEU_PROPOSITION_MAX,
  schemaCreationProposition,
  TITRE_PROPOSITION_MAX,
} from '@allonzy/shared';
import { useRouter } from 'expo-router';
import { useState } from 'react';

import { ErreurClientApi } from '../api';
import { Bouton, ChampSaisie, Ecran, Texte } from '../composants';

type Erreurs = Partial<Record<keyof CreationProposition | 'general', string>>;

export interface FormulairePropositionProps {
  /** Envoie la proposition validée à l'API ; une erreur levée s'affiche sous le formulaire. */
  envoyer: (proposition: CreationProposition) => Promise<unknown>;
}

/**
 * Formulaire d'une proposition d'activité (T05.1) : titre obligatoire, lieu et description
 * facultatifs. Revient à l'écran précédent une fois enregistrée.
 */
export function FormulaireProposition({ envoyer }: FormulairePropositionProps) {
  const router = useRouter();
  const [titre, setTitre] = useState('');
  const [lieu, setLieu] = useState('');
  const [description, setDescription] = useState('');
  const [erreurs, setErreurs] = useState<Erreurs>({});
  const [envoi, setEnvoi] = useState(false);

  async function valider() {
    const resultat = schemaCreationProposition.safeParse({ titre, lieu, description });
    if (!resultat.success) {
      const parChamp: Erreurs = {};
      for (const probleme of resultat.error.issues) {
        const champ = probleme.path[0] as keyof CreationProposition;
        parChamp[champ] ??= probleme.message;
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
    <Ecran>
      <Bouton
        libelle="‹ Agenda"
        variante="contour"
        onPress={() => {
          router.back();
        }}
      />
      <Texte variante="titreEcran">Nouvelle proposition</Texte>
      <ChampSaisie
        libelle="Titre"
        value={titre}
        onChangeText={setTitre}
        placeholder="Randonnée, musée, restaurant…"
        erreur={erreurs.titre}
        maxLength={TITRE_PROPOSITION_MAX}
      />
      <ChampSaisie
        libelle="Lieu (facultatif)"
        value={lieu}
        onChangeText={setLieu}
        erreur={erreurs.lieu}
        maxLength={LIEU_PROPOSITION_MAX}
      />
      <ChampSaisie
        libelle="Description (facultative)"
        value={description}
        onChangeText={setDescription}
        erreur={erreurs.description}
        maxLength={DESCRIPTION_PROPOSITION_MAX}
        multiline
      />
      {erreurs.general ? (
        <Texte couleur="erreur" accessibilityRole="alert">
          {erreurs.general}
        </Texte>
      ) : null}
      <Bouton
        libelle="Proposer l’activité"
        chargement={envoi}
        onPress={() => {
          void valider();
        }}
      />
    </Ecran>
  );
}
