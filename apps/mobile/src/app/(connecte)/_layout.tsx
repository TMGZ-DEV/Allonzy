import { Redirect, Stack, useSegments } from 'expo-router';
import { useState } from 'react';

import { Bouton, Chargement, Ecran, EtatErreur } from '../../composants';
import { useInvitationEnAttente } from '../../invitation/attente';
import { useSession } from '../../session/session';

/**
 * Partie « connecté » : sans session, retour à l'accueil (bienvenue), sans retour arrière possible.
 * Tant que la version en vigueur des conditions d'utilisation n'est pas acceptée (nouveau compte,
 * ou conditions changées), tout écran mène à leur acceptation (T15.8). Puis, tant que le profil n'est pas créé, tout écran mène à sa création. Ensuite, une invitation
 * gardée pendant l'inscription (voir `invitation/[code]`) ramène à son lien pour rejoindre le groupe.
 */
export default function DispositionConnectee() {
  const { connecte, utilisateur } = useSession();
  const segments = useSegments();
  const invitation = useInvitationEnAttente();
  if (!connecte) {
    return <Redirect href="/bienvenue" />;
  }
  // Sans l'utilisateur (réseau absent), on ne sait pas si le profil existe : on attend un nouvel essai.
  if (!utilisateur) {
    return <UtilisateurIndisponible />;
  }
  const ecran = segments.at(-1);
  if (!utilisateur.conditionsAcceptees) {
    return ecran === 'accepter-conditions' ? (
      <Stack screenOptions={{ headerShown: false }} />
    ) : (
      <Redirect href="/accepter-conditions" />
    );
  }
  const surCreation = ecran === 'creer-profil';
  if (!utilisateur.profilCree && !surCreation) {
    return <Redirect href="/creer-profil" />;
  }
  if (utilisateur.profilCree && invitation === undefined) {
    // Stockage pas encore lu : attendre plutôt que d'afficher la liste un instant.
    return (
      <Ecran>
        <Chargement />
      </Ecran>
    );
  }
  if (utilisateur.profilCree && invitation) {
    return <Redirect href={`/invitation/${invitation}`} />;
  }
  return <Stack screenOptions={{ headerShown: false }} />;
}

function UtilisateurIndisponible() {
  const { relireUtilisateur, deconnecter } = useSession();
  const [essai, setEssai] = useState(false);
  return (
    <Ecran>
      {essai ? (
        <Chargement />
      ) : (
        <EtatErreur
          message="Connexion au serveur impossible. Réessaie."
          onReessayer={() => {
            setEssai(true);
            void relireUtilisateur().finally(() => {
              setEssai(false);
            });
          }}
        />
      )}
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
