import { useRouter } from 'expo-router';
import { View } from 'react-native';

import { Avatar, Bouton, Ecran, Texte } from '../../composants';
import { EtatRequete, useMoi, useTirerPourRafraichir } from '../../donnees';
import { useSession } from '../../session/session';
import { useTheme } from '../../theme';

/** Écran « Mon profil » : avatar, pseudo, prénom et bio (modification : T01.6), et la déconnexion. */
export default function Profil() {
  const { deconnecter } = useSession();
  const moi = useMoi();
  const rafraichir = useTirerPourRafraichir(moi.refetch);
  const router = useRouter();
  const theme = useTheme();

  return (
    <Ecran rafraichir={rafraichir}>
      <Texte variante="titreEcran">Mon profil</Texte>
      <EtatRequete requete={moi}>
        {(utilisateur) => (
          <>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.espacements.m }}>
              <Avatar nom={utilisateur.pseudo} />
              <View style={{ flex: 1, gap: theme.espacements.xs }}>
                <Texte variante="corpsFort">{utilisateur.pseudo}</Texte>
                {utilisateur.prenom ? (
                  <Texte couleur="texteSecondaire">{utilisateur.prenom}</Texte>
                ) : null}
              </View>
            </View>
            {utilisateur.bio ? <Texte>{utilisateur.bio}</Texte> : null}
          </>
        )}
      </EtatRequete>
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
    </Ecran>
  );
}
