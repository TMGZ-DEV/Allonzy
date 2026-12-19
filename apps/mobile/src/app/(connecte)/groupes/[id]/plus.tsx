import { useLocalSearchParams, useRouter } from 'expo-router';
import { View } from 'react-native';

import { Avatar, Bouton, ElementListe, Ecran, Texte } from '../../../../composants';
import { EtatRequete, useMembres, useTirerPourRafraichir } from '../../../../donnees';

/** Onglet Plus du groupe : inviter des membres et voir les membres actifs. */
export default function OngletPlus() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const membres = useMembres(id);
  const rafraichir = useTirerPourRafraichir(membres.refetch);
  return (
    <Ecran rafraichir={rafraichir}>
      <Texte variante="titreEcran">Plus</Texte>
      <Bouton
        libelle="Inviter des membres"
        onPress={() => {
          router.push(`/inviter/${id}`);
        }}
      />
      <Texte variante="titreSection">Membres</Texte>
      <EtatRequete requete={membres}>
        {(liste) => (
          <View>
            {/* shortcut: avatar à initiales, en attendant les photos de profil. */}
            {liste.map((membre) => (
              <ElementListe
                key={membre.utilisateurId}
                titre={membre.pseudo}
                sousTitre={membre.role === 'ADMIN' ? 'Administrateur' : undefined}
                gauche={<Avatar nom={membre.pseudo} />}
              />
            ))}
          </View>
        )}
      </EtatRequete>
    </Ecran>
  );
}
