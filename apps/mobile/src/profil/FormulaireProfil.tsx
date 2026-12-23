import { BIO_MAX, type CreationProfil, PRENOM_MAX, schemaCreationProfil } from '@allonzy/shared';
import { type ReactNode, useState } from 'react';

import { ErreurClientApi } from '../api';
import { Bouton, ChampSaisie, Texte } from '../composants';

type Champ = keyof CreationProfil;
type Erreurs = Partial<Record<Champ | 'general', string>>;
export type ValeursProfil = Record<Champ, string>;

interface Props {
  valeursInitiales: ValeursProfil;
  libelleEnvoi: string;
  /** Envoie le profil validé ; une erreur de l'API s'affiche sous le champ ou le formulaire. */
  envoyer: (profil: CreationProfil) => Promise<void>;
  /** Réglages envoyés avec le profil, placés avant le bouton (centres d'intérêt). */
  children?: ReactNode;
}

/**
 * Pseudo obligatoire, prénom et bio facultatifs, validés par le schéma partagé avant l'envoi :
 * le même formulaire sert à la création (T01.1) et à la modification (T01.6) du profil.
 */
export function FormulaireProfil({ valeursInitiales, libelleEnvoi, envoyer, children }: Props) {
  const [valeurs, setValeurs] = useState(valeursInitiales);
  const [erreurs, setErreurs] = useState<Erreurs>({});
  const [envoi, setEnvoi] = useState(false);

  const changer = (champ: Champ) => (texte: string) => {
    setValeurs((avant) => ({ ...avant, [champ]: texte }));
  };

  async function valider() {
    const resultat = schemaCreationProfil.safeParse(valeurs);
    if (!resultat.success) {
      const parChamp: Erreurs = {};
      for (const probleme of resultat.error.issues) {
        const champ = probleme.path[0] as Champ;
        parChamp[champ] ??= probleme.message;
      }
      setErreurs(parChamp);
      return;
    }
    setErreurs({});
    setEnvoi(true);
    try {
      await envoyer(resultat.data);
    } catch (err) {
      if (err instanceof ErreurClientApi && err.code === 'PSEUDO_PRIS') {
        setErreurs({ pseudo: err.message });
      } else {
        setErreurs({
          general:
            err instanceof ErreurClientApi ? err.message : 'Une erreur est survenue. Réessaie.',
        });
      }
    } finally {
      setEnvoi(false);
    }
  }

  return (
    <>
      <ChampSaisie
        libelle="Pseudo"
        value={valeurs.pseudo}
        onChangeText={changer('pseudo')}
        aide="3 à 30 caractères : lettres, chiffres, « - » et « _ »"
        erreur={erreurs.pseudo}
        autoCapitalize="none"
        autoComplete="username"
        autoCorrect={false}
        textContentType="username"
      />
      <ChampSaisie
        libelle="Prénom (facultatif)"
        value={valeurs.prenom}
        onChangeText={changer('prenom')}
        erreur={erreurs.prenom}
        maxLength={PRENOM_MAX}
        autoComplete="given-name"
        textContentType="givenName"
      />
      <ChampSaisie
        libelle="Bio (facultatif)"
        value={valeurs.bio}
        onChangeText={changer('bio')}
        aide={`${String(BIO_MAX)} caractères au plus`}
        erreur={erreurs.bio}
        maxLength={BIO_MAX}
        multiline
      />
      {children}
      {erreurs.general ? (
        <Texte couleur="erreur" accessibilityRole="alert">
          {erreurs.general}
        </Texte>
      ) : null}
      <Bouton
        libelle={libelleEnvoi}
        taille="grand"
        chargement={envoi}
        onPress={() => {
          void valider();
        }}
      />
    </>
  );
}
