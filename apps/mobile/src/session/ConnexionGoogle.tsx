import { type AuthRequest, exchangeCodeAsync } from 'expo-auth-session';
import * as Google from 'expo-auth-session/providers/google';
import * as WebBrowser from 'expo-web-browser';
import { useState } from 'react';

import { ErreurClientApi } from '../api';
import { Bouton, Texte } from '../composants';
import { CONFIG_GOOGLE, type ConfigGoogle } from '../config';
import { useSession } from './session';

// Version web : referme la fenêtre de Google quand elle revient vers l'app.
WebBrowser.maybeCompleteAuthSession();

const ERREUR_GENERIQUE = 'Connexion Google impossible. Réessaie.';

/**
 * Jeton d'identité de la réponse de Google : direct sur le web, sinon obtenu en échangeant
 * le code (PKCE, sans secret client) ; l'échange est fait ici pour en attraper les erreurs.
 */
async function jetonIdentite(
  requete: AuthRequest,
  params: Record<string, string | undefined>,
): Promise<string | undefined> {
  if (params.id_token) return params.id_token;
  if (!params.code) return undefined;
  const reponse = await exchangeCodeAsync(
    {
      clientId: requete.clientId,
      redirectUri: requete.redirectUri,
      code: params.code,
      extraParams: { code_verifier: requete.codeVerifier ?? '' },
    },
    Google.discovery,
  );
  return reponse.idToken;
}

/**
 * Bouton « Continuer avec Google » ; rien sans identifiant client pour cette plateforme.
 * Au premier passage, la partie connectée redirige vers la création du profil.
 */
export function ConnexionGoogle({ config = CONFIG_GOOGLE }: { config?: ConfigGoogle | null }) {
  // Le hook de Google exige l'identifiant de la plateforme : il n'est monté qu'avec la configuration.
  return config ? <BoutonGoogle config={config} /> : null;
}

function BoutonGoogle({ config }: { config: ConfigGoogle }) {
  const { connecterGoogle } = useSession();
  const [requete, , ouvrirGoogle] = Google.useIdTokenAuthRequest({
    ...config,
    shouldAutoExchangeCode: false,
  });
  const [envoi, setEnvoi] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);

  async function continuer() {
    setErreur(null);
    setEnvoi(true);
    try {
      const reponse = await ouvrirGoogle();
      // Fenêtre fermée par l'utilisateur : pas de message.
      if (reponse.type === 'dismiss' || reponse.type === 'cancel') {
        setEnvoi(false);
        return;
      }
      const jeton =
        reponse.type === 'success' && requete
          ? await jetonIdentite(requete, reponse.params)
          : undefined;
      if (!jeton) throw new Error('jeton Google absent');
      // Succès : la session ouverte, la navigation quitte cet écran.
      await connecterGoogle(jeton);
    } catch (err) {
      setErreur(err instanceof ErreurClientApi ? err.message : ERREUR_GENERIQUE);
      setEnvoi(false);
    }
  }

  return (
    <>
      <Bouton
        libelle="Continuer avec Google"
        variante="contour"
        chargement={envoi}
        desactive={!requete}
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
