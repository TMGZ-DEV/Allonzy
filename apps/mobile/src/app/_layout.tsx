import { type ErrorBoundaryProps, Stack } from 'expo-router';
import { useEffect } from 'react';

import { Chargement, Ecran, EtatErreur, EtatVide } from '../composants';
import { FournisseurDonnees } from '../donnees';
import { FournisseurSession, useSession } from '../session/session';
import { FournisseurTempsReel } from '../temps-reel';
import { usePolices } from '../theme';
import { installerSuiviPlantages, signalerPlantage } from '../plantages';

// Avant tout affichage : les erreurs du démarrage sont aussi suivies.
installerSuiviPlantages();

/** Erreur d'affichage d'un écran (attrapée par Expo Router) : signalée, puis proposée à relancer. */
export function ErrorBoundary({ error, retry }: ErrorBoundaryProps) {
  useEffect(() => {
    void signalerPlantage(error, { origine: 'affichage' });
  }, [error]);
  return (
    <Ecran>
      <EtatErreur message="Un problème est survenu." onReessayer={() => void retry()} />
    </Ecran>
  );
}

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
  const { chargement, miseAJourRequise } = useSession();
  // Mise à jour obligatoire (T16.3) : l'API refuse cette version, rien d'autre n'est utilisable.
  if (miseAJourRequise) {
    return (
      <Ecran>
        <EtatVide
          titre="Mise à jour nécessaire"
          message="Cette version d’Allonzy n’est plus prise en charge. Installe la dernière version depuis l’App Store ou Google Play pour continuer."
        />
      </Ecran>
    );
  }
  if (chargement) {
    return (
      <Ecran>
        <Chargement />
      </Ecran>
    );
  }
  return <Stack screenOptions={{ headerShown: false }} />;
}
