import { type Invitation, PSEUDO_MAX, schemaPseudo } from '@allonzy/shared';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { Share } from 'react-native';

import { Bouton, Carte, ChampSaisie, Ecran, Texte } from '../../../composants';
import { messageErreur, useAjouterMembre, useGenererInvitation } from '../../../donnees';

/** « 2026-12-26T18:00:00.000Z » → « 26/12/2026 » (jour local). */
function jourLocal(instant: string): string {
  const date = new Date(instant);
  const deux = (n: number) => String(n).padStart(2, '0');
  return `${deux(date.getDate())}/${deux(date.getMonth() + 1)}/${String(date.getFullYear())}`;
}

/**
 * Inviter des membres (administrateur) : par lien, valable 7 jours et régénérable (l'ancien
 * lien ne vaut plus), ou en ajoutant directement un compte par son pseudo. Les droits sont
 * vérifiés par l'API : un simple membre voit le refus.
 */
export default function Inviter() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  return (
    <Ecran>
      <Bouton
        libelle="‹ Retour"
        variante="contour"
        onPress={() => {
          router.back();
        }}
      />
      <Texte variante="titreEcran">Inviter des membres</Texte>
      <ParLien groupeId={id} />
      <ParPseudo groupeId={id} />
    </Ecran>
  );
}

function ParLien({ groupeId }: { groupeId: string }) {
  const { mutateAsync: generer, isPending } = useGenererInvitation(groupeId);
  const [invitation, setInvitation] = useState<Invitation | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);

  async function creerLien() {
    setErreur(null);
    try {
      setInvitation(await generer());
    } catch (err) {
      setErreur(messageErreur(err));
    }
  }

  return (
    <Carte>
      <Texte variante="titreSection">Par lien</Texte>
      <Texte variante="legende" couleur="texteSecondaire">
        Toute personne qui ouvre le lien rejoint le groupe, après avoir créé son compte si besoin.
        Le lien vaut 7 jours ; en créer un nouveau désactive l’ancien.
      </Texte>
      {invitation ? (
        <>
          <Texte selectable>{invitation.lien}</Texte>
          <Texte variante="legende" couleur="texteSecondaire">
            Valable jusqu’au {jourLocal(invitation.expireLe)}
          </Texte>
          <Bouton
            libelle="Partager le lien"
            onPress={() => {
              void Share.share({
                message: `Rejoins notre voyage sur Allonzy : ${invitation.lien}`,
              }).catch(() => undefined);
            }}
          />
        </>
      ) : null}
      <Bouton
        libelle={invitation ? 'Créer un nouveau lien' : 'Créer un lien'}
        variante={invitation ? 'contour' : 'primaire'}
        chargement={isPending}
        onPress={() => {
          void creerLien();
        }}
      />
      {erreur ? (
        <Texte variante="legende" couleur="erreur">
          {erreur}
        </Texte>
      ) : null}
    </Carte>
  );
}

function ParPseudo({ groupeId }: { groupeId: string }) {
  const { mutateAsync: ajouter, isPending } = useAjouterMembre(groupeId);
  const [pseudo, setPseudo] = useState('');
  const [erreur, setErreur] = useState<string | undefined>();
  const [ajoute, setAjoute] = useState<string | null>(null);

  async function valider() {
    setAjoute(null);
    const lu = schemaPseudo.safeParse(pseudo);
    if (!lu.success) {
      setErreur(lu.error.issues[0]?.message ?? 'Pseudo invalide');
      return;
    }
    setErreur(undefined);
    try {
      const membre = await ajouter({ pseudo: lu.data });
      setAjoute(membre.pseudo);
      setPseudo('');
    } catch (err) {
      setErreur(messageErreur(err));
    }
  }

  return (
    <Carte>
      <Texte variante="titreSection">Par pseudo</Texte>
      <ChampSaisie
        libelle="Pseudo"
        value={pseudo}
        onChangeText={setPseudo}
        aide="Pseudo d’une personne qui a déjà un compte Allonzy"
        erreur={erreur}
        maxLength={PSEUDO_MAX}
        autoCapitalize="none"
        autoCorrect={false}
      />
      <Bouton
        libelle="Ajouter au groupe"
        chargement={isPending}
        onPress={() => {
          void valider();
        }}
      />
      {ajoute ? (
        <Texte variante="legende" couleur="succes">
          {ajoute} fait maintenant partie du groupe.
        </Texte>
      ) : null}
    </Carte>
  );
}
