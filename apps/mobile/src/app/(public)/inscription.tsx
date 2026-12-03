import { MOT_DE_PASSE_MIN, schemaInscription } from '@allonzy/shared';
import { useRouter } from 'expo-router';

import { Bouton, ChampSaisie, Ecran, Texte } from '../../composants';
import { useFormulaireIdentifiants } from '../../session/formulaire';
import { useSession } from '../../session/session';

export default function Inscription() {
  const { inscrire } = useSession();
  const router = useRouter();
  // L'API ne dit pas si l'e-mail est déjà pris : l'échec de la connexion qui suit reste vague.
  const f = useFormulaireIdentifiants(schemaInscription, inscrire, (erreur) =>
    erreur.code === 'IDENTIFIANTS_INVALIDES'
      ? 'Impossible de créer ce compte. Si tu as déjà un compte avec cet e-mail, connecte-toi.'
      : erreur.message,
  );

  return (
    <Ecran>
      <Texte variante="titreEcran">Inscription</Texte>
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
        aide={`${String(MOT_DE_PASSE_MIN)} caractères minimum`}
        erreur={f.erreurs.motDePasse ?? f.erreurs.general}
        secureTextEntry
        autoComplete="new-password"
        textContentType="newPassword"
      />
      <Bouton
        libelle="Créer mon compte"
        chargement={f.envoi}
        onPress={() => {
          void f.valider();
        }}
      />
      <Bouton
        libelle="J'ai déjà un compte"
        variante="contour"
        onPress={() => {
          router.dismissTo('/connexion');
        }}
      />
    </Ecran>
  );
}
