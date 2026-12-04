import { BIO_MAX, type CreationProfil, PRENOM_MAX, schemaCreationProfil } from '@allonzy/shared';
import { useRouter } from 'expo-router';
import { useState } from 'react';

import { ErreurClientApi } from '../../api';
import { Avatar, Bouton, ChampSaisie, Ecran, Texte } from '../../composants';
import { useCreerProfil } from '../../donnees';
import { useSession } from '../../session/session';

type Champ = keyof CreationProfil;
type Erreurs = Partial<Record<Champ | 'general', string>>;

/**
 * Création du profil, juste après l'inscription : pseudo obligatoire, prénom et bio facultatifs.
 * Le prénom est prérempli s'il est déjà connu (donné par Apple à la première connexion).
 */
export default function CreerProfil() {
  const { deconnecter, utilisateur } = useSession();
  const { mutateAsync: creerProfil } = useCreerProfil();
  const router = useRouter();
  const [valeurs, setValeurs] = useState({
    pseudo: '',
    prenom: utilisateur?.prenom ?? '',
    bio: '',
  });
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
      await creerProfil(resultat.data);
      // Mes groupes reste dessous : le retour depuis le profil y mène.
      router.replace('/');
      router.push('/profil');
    } catch (err) {
      if (err instanceof ErreurClientApi && err.code === 'PSEUDO_PRIS') {
        setErreurs({ pseudo: err.message });
      } else {
        setErreurs({
          general:
            err instanceof ErreurClientApi ? err.message : 'Une erreur est survenue. Réessaie.',
        });
      }
      setEnvoi(false);
    }
  }

  return (
    <Ecran>
      <Texte variante="titreEcran">Crée ton profil</Texte>
      <Texte couleur="texteSecondaire">
        Ton pseudo te fait reconnaître par les membres de tes groupes.
      </Texte>
      {/* La photo arrivera avec le stockage d'images ; en attendant, les initiales du pseudo. */}
      {valeurs.pseudo.trim() ? <Avatar nom={valeurs.pseudo.trim()} /> : null}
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
      {erreurs.general ? (
        <Texte couleur="erreur" accessibilityRole="alert">
          {erreurs.general}
        </Texte>
      ) : null}
      <Bouton
        libelle="Enregistrer mon profil"
        chargement={envoi}
        onPress={() => {
          void valider();
        }}
      />
      <Bouton
        libelle="Se déconnecter"
        variante="contour"
        onPress={() => {
          void deconnecter();
        }}
      />
    </Ecran>
  );
}
