import { Redirect, Stack, useSegments } from 'expo-router';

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
  // shortcut: hors ligne au démarrage (utilisateur inconnu), pas de redirection ; elle aura lieu à la prochaine ouverture.
  const surCreation = segments.at(-1) === 'creer-profil';
  if (utilisateur && !utilisateur.profilCree && !surCreation) {
    return <Redirect href="/creer-profil" />;
  }
  return <Stack screenOptions={{ headerShown: false }} />;
}
