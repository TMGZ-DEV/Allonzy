import * as AppleAuthentication from 'expo-apple-authentication';
import { useEffect, useRef, useState } from 'react';
import { Platform } from 'react-native';

import { PRENOM_MAX } from '@allonzy/shared';

import { ErreurClientApi } from '../api';
import { Texte } from '../composants';
import { useTheme } from '../theme';
import { useSession } from './session';

const ERREUR_GENERIQUE = 'Connexion Apple impossible. Réessaie.';

/** Fenêtre d'Apple fermée par l'utilisateur : pas un échec à signaler. */
function estAnnulation(err: unknown): boolean {
  return (
    typeof err === 'object' && err !== null && 'code' in err && err.code === 'ERR_REQUEST_CANCELED'
  );
}

/**
 * Bouton « Continuer avec Apple », sur iOS seulement (obligatoire sur l'App Store dès qu'une
 * connexion Google est proposée). Bouton natif d'Apple : logo, libellé traduit et tailles
 * conformes à sa charte. Au premier passage, la partie connectée ouvre la création du profil.
 */
export function ConnexionApple({ plateforme = Platform.OS }: { plateforme?: typeof Platform.OS }) {
  const [disponible, setDisponible] = useState(false);

  useEffect(() => {
    if (plateforme !== 'ios') return;
    let actif = true;
    AppleAuthentication.isAvailableAsync().then(
      (oui) => {
        if (actif) setDisponible(oui);
      },
      () => undefined,
    );
    return () => {
      actif = false;
    };
  }, [plateforme]);

  return disponible ? <BoutonApple /> : null;
}

function BoutonApple() {
  const { connecterApple } = useSession();
  // Apple ne donne le prénom qu'une fois : gardé jusqu'à une connexion réussie, pour un réessai.
  const prenomRecu = useRef<string | null>(null);
  const theme = useTheme();
  const [envoi, setEnvoi] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);

  async function continuer() {
    if (envoi) return;
    setErreur(null);
    setEnvoi(true);
    try {
      const reponse = await AppleAuthentication.signInAsync({
        requestedScopes: [
          AppleAuthentication.AppleAuthenticationScope.FULL_NAME,
          AppleAuthentication.AppleAuthenticationScope.EMAIL,
        ],
      });
      if (!reponse.identityToken) throw new Error('jeton Apple absent');
      // Apple ne donne le nom qu'à la première autorisation : l'API le garde à la création.
      const nom = Array.from(reponse.fullName?.givenName?.trim() ?? '')
        .slice(0, PRENOM_MAX)
        .join('');
      if (nom !== '') prenomRecu.current = nom;
      // Succès : la session ouverte, la navigation quitte cet écran.
      await connecterApple(reponse.identityToken, prenomRecu.current);
    } catch (err) {
      if (!estAnnulation(err)) {
        setErreur(err instanceof ErreurClientApi ? err.message : ERREUR_GENERIQUE);
      }
      setEnvoi(false);
    }
  }

  return (
    <>
      <AppleAuthentication.AppleAuthenticationButton
        buttonType={AppleAuthentication.AppleAuthenticationButtonType.CONTINUE}
        buttonStyle={
          theme.sombre
            ? AppleAuthentication.AppleAuthenticationButtonStyle.WHITE
            : AppleAuthentication.AppleAuthenticationButtonStyle.BLACK
        }
        cornerRadius={theme.rayons.moyen}
        style={{
          height: theme.tailles.hauteurCommande,
          opacity: envoi ? theme.opacites.desactive : 1,
        }}
        onPress={() => {
          void continuer();
        }}
      />
      {erreur ? (
        <Texte variante="legende" couleur="erreur" accessibilityRole="alert">
          {erreur}
        </Texte>
      ) : null}
    </>
  );
}
