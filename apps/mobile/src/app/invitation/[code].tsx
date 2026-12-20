import { schemaCodeInvitation } from '@allonzy/shared';
import { type Href, useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';

import { ErreurClientApi } from '../../api';
import { Bouton, Chargement, Ecran, EtatErreur, Texte } from '../../composants';
import { messageErreur, useAccepterInvitation } from '../../donnees';
import { invitationEnAttente } from '../../invitation/attente';
import { useSession } from '../../session/session';

/**
 * Lien d'invitation (`https://…/invitation/<code>` ou `allonzy://invitation/<code>`).
 * Sans compte ou sans profil : le code est gardé, puis la connexion ou la création du compte
 * et du profil ramènent ici (voir `(connecte)/_layout`). Connecté : rejoint le groupe et l'ouvre.
 * Le code n'est jamais une preuve d'accès côté app : seule l'API décide.
 */
export default function Invitation() {
  const { code } = useLocalSearchParams<{ code: string }>();
  const { connecte, utilisateur } = useSession();

  if (!schemaCodeInvitation.safeParse(code).success) {
    return (
      <Refus message="Ce lien d’invitation est invalide. Demande un nouveau lien à l’administrateur du groupe." />
    );
  }
  if (!connecte || !utilisateur?.profilCree || !utilisateur.conditionsAcceptees) {
    // Hors ligne (utilisateur illisible), conditions à accepter ou profil à créer : la partie connectée s'en charge.
    return <MiseEnAttente code={code} cible={connecte ? '/' : '/bienvenue'} />;
  }
  return <Rejoindre code={code} />;
}

function MiseEnAttente({ code, cible }: { code: string; cible: Href }) {
  const router = useRouter();
  useEffect(() => {
    void invitationEnAttente
      .garder(code)
      .catch(() => undefined)
      .finally(() => {
        router.replace(cible);
      });
  }, [code, cible, router]);
  return (
    <Ecran>
      <Chargement message="Préparation de ton invitation…" />
    </Ecran>
  );
}

function Rejoindre({ code }: { code: string }) {
  const router = useRouter();
  const { mutateAsync: accepter } = useAccepterInvitation();
  const [erreur, setErreur] = useState<{ message: string; reessayable: boolean } | null>(null);
  const lance = useRef(false);

  async function rejoindre() {
    setErreur(null);
    try {
      const { groupeId } = await accepter(code);
      await invitationEnAttente.oublier().catch(() => undefined);
      router.replace(`/groupes/${groupeId}`);
    } catch (err) {
      // Refus de l'API (lien expiré, remplacé, inconnu) : le code ne servira plus, on l'oublie.
      const reessayable =
        !(err instanceof ErreurClientApi) || err.statut === 0 || err.statut >= 500;
      if (!reessayable) await invitationEnAttente.oublier().catch(() => undefined);
      setErreur({ message: messageErreur(err), reessayable });
    }
  }

  useEffect(() => {
    if (lance.current) return;
    lance.current = true;
    void rejoindre();
  });

  if (!erreur) {
    return (
      <Ecran>
        <Chargement message="Arrivée dans le groupe…" />
      </Ecran>
    );
  }
  return (
    <Refus
      message={erreur.message}
      onReessayer={
        erreur.reessayable
          ? () => {
              void rejoindre();
            }
          : undefined
      }
    />
  );
}

function Refus({
  message,
  onReessayer,
}: {
  message: string;
  onReessayer?: (() => void) | undefined;
}) {
  const router = useRouter();
  return (
    <Ecran>
      <Texte variante="titreEcran">Invitation</Texte>
      <EtatErreur message={message} onReessayer={onReessayer} />
      <Bouton
        libelle="Aller à mes groupes"
        variante="contour"
        onPress={() => {
          // Quitter abandonne l'invitation : sinon la partie connectée y ramènerait aussitôt.
          void invitationEnAttente
            .oublier()
            .catch(() => undefined)
            .finally(() => {
              router.replace('/');
            });
        }}
      />
    </Ecran>
  );
}
