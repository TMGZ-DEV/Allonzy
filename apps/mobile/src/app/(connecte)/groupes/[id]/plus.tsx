import { useLocalSearchParams, useRouter } from 'expo-router';

import { Bouton, Ecran, EtatVide, Texte } from '../../../../composants';

/** Onglet Plus du groupe : inviter des membres ; la liste des membres viendra avec T02.4. */
export default function OngletPlus() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  return (
    <Ecran>
      <Texte variante="titreEcran">Plus</Texte>
      <Bouton
        libelle="Inviter des membres"
        onPress={() => {
          router.push(`/inviter/${id}`);
        }}
      />
      <EtatVide
        titre="Bientôt disponible"
        message="Membres, listes, photos et réglages apparaîtront ici."
      />
    </Ecran>
  );
}
