import { useRouter } from 'expo-router';

import { Bouton, Ecran, EtatVide, Texte } from '../../composants';

/** Écran racine « Mes groupes », vide jusqu'à T02.5. */
export default function MesGroupes() {
  const router = useRouter();

  return (
    <Ecran>
      <Texte variante="titreEcran">Mes groupes</Texte>
      <Bouton
        libelle="Mon profil"
        variante="contour"
        onPress={() => {
          router.push('/profil');
        }}
      />
      <EtatVide titre="Aucun groupe" message="Tes groupes de voyage apparaîtront ici." />
      <Bouton
        libelle="Créer un groupe"
        onPress={() => {
          router.push('/nouveau-groupe');
        }}
      />
      {/* shortcut: groupe d'exemple pour atteindre les onglets tant que la liste n'existe pas. */}
      <Bouton
        libelle="Ouvrir un groupe d'exemple"
        variante="secondaire"
        onPress={() => {
          router.push('/groupes/exemple');
        }}
      />
    </Ecran>
  );
}
