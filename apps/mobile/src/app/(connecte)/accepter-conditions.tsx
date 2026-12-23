import { CODE_CONDITIONS_PERIMEES, CONDITIONS_UTILISATION } from '@allonzy/shared';
import { useRouter } from 'expo-router';
import { useState } from 'react';

import { ErreurClientApi } from '../../api';
import { Bouton, Ecran, Lien, Texte } from '../../composants';
import { messageErreur, useAccepterConditions } from '../../donnees';
import { TexteLegal } from '../../legal/TexteLegal';
import { useSession } from '../../session/session';

/**
 * Acceptation des conditions d'utilisation (T15.8) : juste après la création du compte (e-mail,
 * Google ou Apple), puis à chaque nouvelle version. L'API enregistre la version et la date.
 */
export default function AccepterConditions() {
  const { deconnecter, utilisateur } = useSession();
  const { mutateAsync: accepter, isPending } = useAccepterConditions();
  const router = useRouter();
  const [erreur, setErreur] = useState<string | null>(null);
  // Profil déjà créé : ce sont des conditions modifiées, pas un nouveau compte.
  const nouvelleVersion = utilisateur?.profilCree === true;

  return (
    <Ecran>
      <Texte couleur="texteSecondaire">
        {nouvelleVersion
          ? 'Nos conditions d’utilisation ont changé. Lis-les et accepte-les pour continuer.'
          : 'Avant de commencer, lis et accepte les conditions d’utilisation d’Allonzy.'}
      </Texte>
      <TexteLegal titre="Conditions d’utilisation" document={CONDITIONS_UTILISATION} />
      <Lien
        libelle="Politique de confidentialité"
        onPress={() => {
          router.push('/confidentialite');
        }}
      />
      {erreur ? (
        <Texte couleur="erreur" accessibilityRole="alert">
          {erreur}
        </Texte>
      ) : null}
      <Bouton
        libelle="J’accepte les conditions"
        taille="grand"
        chargement={isPending}
        onPress={() => {
          setErreur(null);
          accepter(CONDITIONS_UTILISATION.version).then(
            () => {
              // Nouveau compte : la partie connectée mène ensuite à la création du profil.
              router.replace('/');
            },
            (err: unknown) => {
              setErreur(
                err instanceof ErreurClientApi && err.code === CODE_CONDITIONS_PERIMEES
                  ? 'Ces conditions ne sont plus à jour : mets l’app à jour pour lire la nouvelle version.'
                  : messageErreur(err),
              );
            },
          );
        }}
      />
      <Bouton
        libelle="Refuser et se déconnecter"
        variante="neutre"
        taille="grand"
        onPress={() => {
          void deconnecter();
        }}
      />
    </Ecran>
  );
}
