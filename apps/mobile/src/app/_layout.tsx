import { Stack } from 'expo-router';

import { Chargement, Ecran } from '../composants';
import { FournisseurSession } from '../session/session';
import { usePolices } from '../theme';

/**
 * Racine de la navigation (carte : docs/design/maquettes/navigation.md).
 * Deux groupes : (public) pour la connexion et l'inscription, (connecte) pour le reste ;
 * chacun redirige vers l'autre selon l'état de la session.
 */
export default function Racine() {
  const policesPretes = usePolices();

  if (!policesPretes) {
    return (
      <Ecran>
        <Chargement />
      </Ecran>
    );
  }

  return (
    <FournisseurSession>
      <Stack screenOptions={{ headerShown: false }} />
    </FournisseurSession>
  );
}
