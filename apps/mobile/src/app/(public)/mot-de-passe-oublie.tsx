import { schemaMotDePasseOublie } from '@allonzy/shared';
import { useRouter } from 'expo-router';
import { useState } from 'react';

import { ErreurClientApi } from '../../api';
import { Bouton, ChampSaisie, Ecran, EnTetePage, Retour, Texte } from '../../composants';
import { useSession } from '../../session/session';

/**
 * Mot de passe oublié : l'API envoie un lien valable 30 minutes, qui ouvre une page web où
 * choisir le nouveau mot de passe. La confirmation ne dit jamais si le compte existe.
 */
export default function MotDePasseOublie() {
  const { demanderReinitialisation } = useSession();
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [erreur, setErreur] = useState<string>();
  const [envoi, setEnvoi] = useState(false);
  const [envoye, setEnvoye] = useState(false);

  async function envoyer() {
    const resultat = schemaMotDePasseOublie.safeParse({ email });
    if (!resultat.success) {
      setErreur(resultat.error.issues[0]?.message ?? 'E-mail invalide');
      return;
    }
    setErreur(undefined);
    setEnvoi(true);
    try {
      await demanderReinitialisation(resultat.data);
      setEnvoye(true);
    } catch (err) {
      setErreur(
        err instanceof ErreurClientApi ? err.message : 'Une erreur est survenue. Réessaie.',
      );
    } finally {
      setEnvoi(false);
    }
  }

  return (
    <Ecran>
      <Retour
        libelle="Retour à la connexion"
        onPress={() => {
          router.dismissTo('/connexion');
        }}
      />
      <EnTetePage titre="Mot de passe oublié" />
      {envoye ? (
        <Texte>
          Si un compte existe avec cet e-mail, un lien vient de lui être envoyé. Ouvre-le dans les
          30 minutes pour choisir un nouveau mot de passe.
        </Texte>
      ) : (
        <>
          <Texte couleur="texteSecondaire">
            Indique l’e-mail de ton compte : tu recevras un lien pour choisir un nouveau mot de
            passe.
          </Texte>
          <ChampSaisie
            libelle="E-mail"
            value={email}
            onChangeText={setEmail}
            erreur={erreur}
            autoCapitalize="none"
            autoComplete="email"
            keyboardType="email-address"
            textContentType="emailAddress"
          />
          <Bouton
            libelle="Recevoir un lien"
            taille="grand"
            chargement={envoi}
            onPress={() => {
              void envoyer();
            }}
          />
        </>
      )}
    </Ecran>
  );
}
