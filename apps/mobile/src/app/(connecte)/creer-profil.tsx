import { useRouter } from 'expo-router';

import { Bouton, Ecran, Texte } from '../../composants';
import { useCreerProfil } from '../../donnees';
import { FormulaireProfil } from '../../profil/FormulaireProfil';
import { useSession } from '../../session/session';

/**
 * Création du profil, juste après l'inscription : pseudo obligatoire, prénom et bio facultatifs.
 * Le prénom est prérempli s'il est déjà connu (donné par Apple à la première connexion).
 */
export default function CreerProfil() {
  const { deconnecter, utilisateur } = useSession();
  const { mutateAsync: creerProfil } = useCreerProfil();
  const router = useRouter();

  return (
    <Ecran>
      <Texte variante="titreEcran">Crée ton profil</Texte>
      <Texte couleur="texteSecondaire">
        Ton pseudo te fait reconnaître par les membres de tes groupes.
      </Texte>
      <FormulaireProfil
        valeursInitiales={{ pseudo: '', prenom: utilisateur?.prenom ?? '', bio: '' }}
        libelleEnvoi="Enregistrer mon profil"
        envoyer={async (profil) => {
          await creerProfil(profil);
          // Mes groupes reste dessous : le retour depuis le profil y mène.
          router.replace('/');
          router.push('/profil');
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
