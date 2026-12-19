import { classerGroupes, type Groupe, nomPays } from '@allonzy/shared';
import { useRouter } from 'expo-router';
import { View } from 'react-native';

import { Bouton, ElementListe, Ecran, Texte } from '../../composants';
import { aujourdhui, periodeAffichee } from '../../dates';
import { EtatRequete, useMesGroupes, useTirerPourRafraichir } from '../../donnees';

/** « Lisbonne, Portugal », ou le pays seul quand le groupe n'a pas de ville. */
function destination(groupe: Groupe): string {
  const pays = nomPays(groupe.paysCode);
  return groupe.ville ? `${groupe.ville}, ${pays}` : pays;
}

/**
 * Écran racine « Mes groupes » : voyages à venir et en cours en haut, terminés en bas (selon le
 * jour de l'appareil). Toucher un groupe ouvre ses onglets.
 */
export default function MesGroupes() {
  const router = useRouter();
  const groupes = useMesGroupes();
  const rafraichir = useTirerPourRafraichir(groupes.refetch);
  const creer = () => {
    router.push('/nouveau-groupe');
  };

  const section = (titre: string, liste: Groupe[]) =>
    liste.length > 0 && (
      <View>
        <Texte variante="legende" couleur="texteSecondaire" accessibilityRole="header">
          {titre}
        </Texte>
        {liste.map((groupe) => (
          <ElementListe
            key={groupe.id}
            titre={groupe.nom}
            sousTitre={`${destination(groupe)} · ${periodeAffichee(groupe.dateDebut, groupe.dateFin)}`}
            onPress={() => {
              router.push(`/groupes/${groupe.id}`);
            }}
          />
        ))}
      </View>
    );

  return (
    <Ecran rafraichir={rafraichir}>
      <Texte variante="titreEcran">Mes groupes</Texte>
      <Bouton
        libelle="Mon profil"
        variante="contour"
        onPress={() => {
          router.push('/profil');
        }}
      />
      <EtatRequete
        requete={groupes}
        vide={{
          estVide: (liste) => liste.length === 0,
          titre: "Aucun voyage pour l'instant",
          message: "Crée un groupe ou rejoins tes amis en ouvrant leur lien d'invitation.",
          action: { libelle: 'Créer un groupe', onPress: creer },
        }}
      >
        {(liste) => {
          const { aVenirEtEnCours, termines } = classerGroupes(liste, aujourdhui());
          return (
            <View>
              {section('À venir et en cours', aVenirEtEnCours)}
              {section('Terminés', termines)}
              <Bouton libelle="Créer un groupe" onPress={creer} />
            </View>
          );
        }}
      </EtatRequete>
    </Ecran>
  );
}
