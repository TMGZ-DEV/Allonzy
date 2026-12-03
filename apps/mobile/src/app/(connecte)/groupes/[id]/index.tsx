import { useRouter } from 'expo-router';

import { Bouton, Ecran, EtatVide, Texte } from '../../../../composants';

/** Onglet Accueil du groupe, vide ; « ‹ Mes groupes » ramène à la liste. */
export default function AccueilGroupe() {
  const router = useRouter();

  return (
    <Ecran>
      <Bouton
        libelle="‹ Mes groupes"
        variante="contour"
        onPress={() => {
          router.dismissTo('/');
        }}
      />
      <Texte variante="titreEcran">Accueil</Texte>
      <EtatVide titre="Rien pour l'instant" message="Le résumé du voyage apparaîtra ici." />
    </Ecran>
  );
}
