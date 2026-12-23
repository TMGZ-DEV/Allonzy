import { useRouter } from 'expo-router';

import { Ecran, EnTetePage, Menu, Retour } from '../../composants';

/** « Textes légaux » du profil : la politique de confidentialité et les conditions d'utilisation. */
export default function TextesLegaux() {
  const router = useRouter();
  return (
    <Ecran>
      <Retour
        libelle="Mon profil"
        onPress={() => {
          router.back();
        }}
      />
      <EnTetePage titre="Textes légaux" />
      <Menu
        entrees={[
          {
            libelle: 'Politique de confidentialité',
            onPress: () => {
              router.push('/confidentialite');
            },
          },
          {
            libelle: 'Conditions d’utilisation',
            onPress: () => {
              router.push('/conditions');
            },
          },
        ]}
      />
    </Ecran>
  );
}
