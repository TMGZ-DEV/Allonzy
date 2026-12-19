import { Redirect, Stack } from 'expo-router';

import { useSession } from '../../session/session';

/** Pile « non connecté » : bienvenue, connexion et inscription par e-mail, mot de passe oublié.
 *  Une session ouverte renvoie à Mes groupes. */
export default function DispositionPublique() {
  const { connecte } = useSession();
  if (connecte) {
    return <Redirect href="/" />;
  }
  return <Stack screenOptions={{ headerShown: false }} />;
}
