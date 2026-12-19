import { schemaConnexion } from '@allonzy/shared';
import { useRouter } from 'expo-router';

import { Bouton, ChampSaisie, Ecran, Lien, Texte } from '../../composants';
import { useFormulaireIdentifiants } from '../../session/formulaire';
import { useSession } from '../../session/session';

/** Connexion par e-mail, ouverte depuis le lien « Continuer avec un e-mail » de l'accueil. */
export default function Connexion() {
  const { connecter } = useSession();
  const router = useRouter();
  const f = useFormulaireIdentifiants(schemaConnexion, connecter);

  return (
    <Ecran>
      <Texte variante="titreEcran">Connexion</Texte>
      <ChampSaisie
        libelle="E-mail"
        value={f.email}
        onChangeText={f.setEmail}
        erreur={f.erreurs.email}
        autoCapitalize="none"
        autoComplete="email"
        keyboardType="email-address"
        textContentType="emailAddress"
      />
      <ChampSaisie
        libelle="Mot de passe"
        value={f.motDePasse}
        onChangeText={f.setMotDePasse}
        erreur={f.erreurs.motDePasse ?? f.erreurs.general}
        secureTextEntry
        autoComplete="current-password"
        textContentType="password"
      />
      <Bouton
        libelle="Se connecter"
        chargement={f.envoi}
        onPress={() => {
          void f.valider();
        }}
      />
      <Lien
        libelle="Mot de passe oublié ?"
        onPress={() => {
          router.push('/mot-de-passe-oublie');
        }}
      />
      <Texte variante="legende" couleur="texteSecondaire">
        Pas encore de compte ?
      </Texte>
      <Bouton
        libelle="Créer un compte"
        variante="contour"
        onPress={() => {
          router.push('/inscription');
        }}
      />
      <Lien
        libelle="Autres moyens de connexion"
        onPress={() => {
          router.dismissTo('/bienvenue');
        }}
      />
    </Ecran>
  );
}
