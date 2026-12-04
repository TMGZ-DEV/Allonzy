import { Redirect, Stack, useSegments } from 'expo-router';
import { useState } from 'react';

import { Bouton, Chargement, Ecran, EtatErreur } from '../../composants';
import { useSession } from '../../session/session';

/**
 * Partie « connecté » : sans session, retour à la connexion, sans retour arrière possible.
 * Tant que le profil n'est pas créé, tout écran mène à sa création.
 */
export default function DispositionConnectee() {
  const { connecte, utilisateur } = useSession();
  const segments = useSegments();
  if (!connecte) {
    return <Redirect href="/connexion" />;
  }
  // Sans l'utilisateur (réseau absent), on ne sait pas si le profil existe : on attend un nouvel essai.
  if (!utilisateur) {
    return <UtilisateurIndisponible />;
  }
  const surCreation = segments.at(-1) === 'creer-profil';
  if (!utilisateur.profilCree && !surCreation) {
    return <Redirect href="/creer-profil" />;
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
