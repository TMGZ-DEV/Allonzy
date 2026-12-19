import { useRouter } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { Avatar, Bouton, Ecran, Texte } from '../../composants';
import { EtatRequete, useModifierProfil, useMoi, useTirerPourRafraichir } from '../../donnees';
import { FormulaireProfil } from '../../profil/FormulaireProfil';
import { useSession } from '../../session/session';
import { useTheme } from '../../theme';

/**
 * Écran « Mon profil » : avatar, pseudo, prénom et bio, leur modification (mode édition
 * sur le même écran) et la déconnexion.
 */
export default function Profil() {
  const { deconnecter } = useSession();
  const moi = useMoi();
  const { mutateAsync: modifierProfil } = useModifierProfil();
  const rafraichir = useTirerPourRafraichir(moi.refetch);
  const router = useRouter();
  const theme = useTheme();
  const [edition, setEdition] = useState(false);

  return (
    <Ecran rafraichir={edition ? undefined : rafraichir}>
      <Texte variante="titreEcran">{edition ? 'Modifier mon profil' : 'Mon profil'}</Texte>
      <EtatRequete requete={moi}>
        {(utilisateur) =>
          edition ? (
            <>
              <FormulaireProfil
                valeursInitiales={{
                  pseudo: utilisateur.pseudo,
                  prenom: utilisateur.prenom ?? '',
                  bio: utilisateur.bio ?? '',
                }}
                libelleEnvoi="Enregistrer"
                envoyer={async (profil) => {
                  await modifierProfil(profil);
                  setEdition(false);
                }}
              />
              <Bouton
                libelle="Annuler"
                variante="contour"
                onPress={() => {
                  setEdition(false);
                }}
              />
            </>
          ) : (
            <>
              <View
                style={{ flexDirection: 'row', alignItems: 'center', gap: theme.espacements.m }}
              >
                <Avatar nom={utilisateur.pseudo} />
                <View style={{ flex: 1, gap: theme.espacements.xs }}>
                  <Texte variante="corpsFort">{utilisateur.pseudo}</Texte>
                  {utilisateur.prenom ? (
                    <Texte couleur="texteSecondaire">{utilisateur.prenom}</Texte>
                  ) : null}
                </View>
              </View>
              {utilisateur.bio ? <Texte>{utilisateur.bio}</Texte> : null}
              <Bouton
                libelle="Modifier mon profil"
                onPress={() => {
                  setEdition(true);
                }}
              />
            </>
          )
        }
      </EtatRequete>
      {edition ? null : (
        <>
          <Bouton
            libelle="Se déconnecter"
            variante="contour"
            onPress={() => {
              void deconnecter();
            }}
          />
          {__DEV__ ? (
            <Bouton
              libelle="Catalogue des composants"
              variante="contour"
              onPress={() => {
                router.push('/demo');
              }}
            />
          ) : null}
        </>
      )}
    </Ecran>
  );
}
