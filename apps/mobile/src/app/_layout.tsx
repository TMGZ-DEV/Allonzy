import { Stack } from 'expo-router';

import { Chargement, Ecran } from '../composants';
import { FournisseurDonnees } from '../donnees';
import { FournisseurSession, useSession } from '../session/session';
import { FournisseurTempsReel } from '../temps-reel';
import { usePolices } from '../theme';

/**
 * Racine de la navigation (carte : docs/design/maquettes/navigation.md).
 * Deux groupes : (public) pour l'accueil, la connexion et l'inscription, (connecte) pour le reste ;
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
      <FournisseurDonnees>
        <FournisseurTempsReel>
          <Navigation />
        </FournisseurTempsReel>
      </FournisseurDonnees>
    </FournisseurSession>
  );
}

/** Attend la vérification de la session stockée avant de choisir la pile. */
function Navigation() {
  const { chargement } = useSession();
  if (chargement) {
    return (
      <Ecran>
        <Chargement />
      </Ecran>
    );
  }
  return <Stack screenOptions={{ headerShown: false }} />;
}
