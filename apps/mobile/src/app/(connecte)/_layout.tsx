import { Redirect, Stack } from 'expo-router';

import { useSession } from '../../session/session';

/** Partie « connecté » : sans session, retour à la connexion, sans retour arrière possible. */
export default function DispositionConnectee() {
  const { connecte } = useSession();
  if (!connecte) {
    return <Redirect href="/connexion" />;
  }
  return <Stack screenOptions={{ headerShown: false }} />;
}
