import {
  MESSAGE_MAX,
  OPTION_SONDAGE_MAX,
  schemaEnvoiMessage,
  SONDAGE_OPTIONS_MAX,
  SONDAGE_OPTIONS_MIN,
} from '@allonzy/shared';
import { useState } from 'react';
import { ScrollView, View } from 'react-native';

import { Bouton, ChampSaisie, EnTeteFormulaire, Lien, Texte } from '../composants';
import { theme } from '../theme';

export interface FormulaireSondageProps {
  /** Publie le sondage ; la promesse rejetée garde le formulaire ouvert avec le message. */
  onPublier: (sondage: { contenu: string; options: string[] }) => Promise<void>;
  onAnnuler: () => void;
}

/**
 * Création d'un sondage dans la conversation (T03.4) : une question et de 2 à 6 options. Le
 * bouton « Publier » attend une saisie valide (mêmes règles que l'API, schéma partagé).
 */
export function FormulaireSondage({ onPublier, onAnnuler }: FormulaireSondageProps) {
  const [question, setQuestion] = useState('');
  const [options, setOptions] = useState<string[]>(() =>
    Array.from({ length: SONDAGE_OPTIONS_MIN }, () => ''),
  );
  const [envoi, setEnvoi] = useState(false);
  const [erreur, setErreur] = useState<string>();

  // Les options laissées vides ne comptent pas : on peut en prévoir une de trop.
  const lu = schemaEnvoiMessage.safeParse({
    contenu: question,
    options: options.filter((o) => o.trim() !== ''),
  });
  // Seulement le doublon, une fois la saisie entamée : le reste se voit au bouton désactivé.
  const doublon = lu.error?.issues.find(
    (i) => i.path.length === 1 && i.path[0] === 'options' && i.code === 'custom',
  );

  const publier = () => {
    if (!lu.success || !lu.data.options) return;
    setEnvoi(true);
    setErreur(undefined);
    onPublier({ contenu: lu.data.contenu, options: lu.data.options }).catch((err: unknown) => {
      setEnvoi(false);
      setErreur(err instanceof Error ? err.message : 'Le sondage n’a pas pu être publié.');
    });
  };

  return (
    <ScrollView
      contentContainerStyle={{
        flexGrow: 1,
        paddingHorizontal: theme.tailles.margeEcran,
        paddingBottom: theme.espacements.e24,
        gap: theme.espacements.e14,
      }}
      keyboardShouldPersistTaps="handled"
    >
      <EnTeteFormulaire titre="Nouveau sondage" retour="Retour aux messages" onRetour={onAnnuler} />
      <ChampSaisie
        libelle="Question"
        placeholder="On mange où ce soir ?"
        value={question}
        onChangeText={setQuestion}
        maxLength={MESSAGE_MAX}
      />
      {options.map((option, i) => (
        <View key={String(i)} style={{ gap: theme.espacements.e4 }}>
          <ChampSaisie
            libelle={`Option ${String(i + 1)}`}
            value={option}
            onChangeText={(texte) => {
              setOptions((liste) => liste.map((o, j) => (j === i ? texte : o)));
            }}
            maxLength={OPTION_SONDAGE_MAX}
          />
          {options.length > SONDAGE_OPTIONS_MIN && (
            <Lien
              libelle={`Retirer l’option ${String(i + 1)}`}
              onPress={() => {
                setOptions((liste) => liste.filter((_, j) => j !== i));
              }}
            />
          )}
        </View>
      ))}
      {options.length < SONDAGE_OPTIONS_MAX && (
        <Lien
          libelle="Ajouter une option"
          onPress={() => {
            setOptions((liste) => [...liste, '']);
          }}
        />
      )}
      {(erreur ?? doublon) && (
        <Texte couleur="erreur" accessibilityLiveRegion="polite">
          {erreur ?? doublon?.message}
        </Texte>
      )}
      <Bouton
        libelle="Publier le sondage"
        taille="grand"
        onPress={publier}
        desactive={!lu.success}
        chargement={envoi}
        style={{ marginTop: 'auto' }}
      />
    </ScrollView>
  );
}
