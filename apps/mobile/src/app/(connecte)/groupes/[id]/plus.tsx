import type { MembreGroupe } from '@allonzy/shared';
import { type Href, useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { ErreurClientApi } from '../../../../api';
import {
  Avatar,
  Bouton,
  Confirmation,
  ElementListe,
  Ecran,
  EnTetePage,
  Icone,
  type NomIcone,
  Texte,
} from '../../../../composants';
import {
  EtatRequete,
  useGroupe,
  useMembres,
  useMoi,
  useQuitterGroupe,
  useRetirerMembre,
  useTirerPourRafraichir,
  useTransfererAdmin,
} from '../../../../donnees';
import { moiEnDernier, useAvatars } from '../../../../membres';
import { ReglageNotifications } from '../../../../notifications/ReglageNotifications';
import { useGroupeCourant } from '../../../../groupes/courant';
import { theme, type NomCouleur } from '../../../../theme';

interface Tuile {
  libelle: string;
  icone: NomIcone;
  couleur: NomCouleur;
  cible: Href;
}

const tuiles = (id: string): Tuile[] => [
  { libelle: 'Inviter des membres', icone: 'inviter', couleur: 'jaune', cible: `/inviter/${id}` },
  { libelle: 'Liste commune', icone: 'liste', couleur: 'menthe', cible: `/liste/${id}` },
  {
    libelle: 'Ma liste personnelle',
    icone: 'listePersonnelle',
    couleur: 'lilas',
    cible: '/ma-liste',
  },
  { libelle: 'Galerie photo', icone: 'photo', couleur: 'rose', cible: `/galerie/${id}` },
  { libelle: 'Carte des activités', icone: 'epingle', couleur: 'bleu', cible: `/carte/${id}` },
  {
    libelle: 'Disponibilités',
    icone: 'disponibilites',
    couleur: 'corail',
    cible: `/disponibilites/${id}`,
  },
];

/**
 * Onglet Plus du groupe (maquette « 14 ») : les autres écrans en tuiles, les notifications (T11.0)
 * et les membres. L'administrateur peut retirer un membre (T02.3) ; chacun peut quitter le groupe
 * (T02.6), l'administrateur seulement s'il est le dernier membre. Sinon il choisit d'abord dans la
 * liste le membre à qui donner son rôle (T02.7).
 */
export default function OngletPlus() {
  const id = useGroupeCourant();
  const router = useRouter();
  const groupe = useGroupe(id);
  const membres = useMembres(id);
  const rafraichir = useTirerPourRafraichir(membres.refetch);

  return (
    <Ecran rafraichir={rafraichir} ecart="e10" onglet>
      <EnTetePage surtitre={groupe?.nom ?? ''} titre="Plus" />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: theme.espacements.e8 }}>
        {tuiles(id).map(({ libelle, icone, couleur, cible }) => {
          const encre = couleur === 'bleu' ? 'blanc' : 'encre';
          return (
            <Pressable
              key={libelle}
              accessibilityRole="button"
              accessibilityLabel={libelle}
              onPress={() => {
                router.push(cible);
              }}
              style={({ pressed }) => ({
                // Deux tuiles égales par ligne ; une seule si l'écran est trop étroit.
                flexGrow: 1,
                flexBasis: '45%',
                minHeight: theme.tailles.tuileMenu,
                paddingHorizontal: theme.espacements.e12,
                borderRadius: theme.rayons.tuile,
                backgroundColor: theme.couleurs[couleur],
                flexDirection: 'row',
                alignItems: 'center',
                gap: theme.espacements.e10,
                opacity: pressed ? theme.opacites.appui : 1,
              })}
            >
              <Icone nom={icone} couleur={encre} />
              <Texte variante="bouton" couleur={encre} style={{ flexShrink: 1 }}>
                {libelle}
              </Texte>
            </Pressable>
          );
        })}
      </View>
      <ReglageNotifications groupeId={id} />
      <EtatRequete requete={membres}>
        {(liste) => (
          <Membres
            groupeId={id}
            liste={liste}
            relire={() => {
              void membres.refetch();
            }}
          />
        )}
      </EtatRequete>
    </Ecran>
  );
}

/** Action demandée, en attente de confirmation. */
type Demande = { type: 'retirer' | 'nommer'; membre: MembreGroupe } | { type: 'quitter' };

function Membres({
  groupeId,
  liste,
  relire,
}: {
  groupeId: string;
  liste: MembreGroupe[];
  relire: () => void;
}) {
  const router = useRouter();
  const moiId = useMoi().data?.id;
  const avatar = useAvatars(groupeId);
  const { mutateAsync: retirerMembre } = useRetirerMembre(groupeId);
  const { mutateAsync: quitterGroupe } = useQuitterGroupe(groupeId);
  const { mutateAsync: transfererAdmin } = useTransfererAdmin(groupeId);
  /** Gardée après la fermeture : la feuille ne change pas de texte pendant qu'elle disparaît. */
  const [demande, setDemande] = useState<Demande | null>(null);
  const [confirmation, setConfirmation] = useState(false);
  /** Choix du nouvel administrateur en cours : la liste propose « Choisir » sur chaque membre. */
  const [choixAdmin, setChoixAdmin] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  // L'interface suit le rôle renvoyé par l'API ; le serveur revérifie à chaque action.
  const suisAdmin = liste.some((m) => m.utilisateurId === moiId && m.role === 'ADMIN');
  const dernier = liste.length === 1;

  async function agir(d: Demande) {
    try {
      if (d.type === 'quitter') {
        await quitterGroupe();
        router.dismissTo('/');
      } else if (d.type === 'retirer') await retirerMembre(d.membre.utilisateurId);
      else {
        await transfererAdmin(d.membre.utilisateurId);
        setChoixAdmin(false);
      }
    } catch (err) {
      // Membre déjà parti ou rôle déjà perdu (autre appareil) : la liste relue montre l'état réel.
      if (
        d.type !== 'quitter' &&
        err instanceof ErreurClientApi &&
        (err.statut === 403 || err.statut === 404)
      ) {
        setChoixAdmin(false);
        setMessage(err.message);
        relire();
        return;
      }
      throw err;
    }
  }

  function demander(d: Demande) {
    setMessage(null);
    setDemande(d);
    setConfirmation(true);
  }

  return (
    <>
      <Texte variante="titreSection" accessibilityRole="header">
        {`Membres · ${String(liste.length)}`}
      </Texte>
      <View>
        {moiEnDernier(liste, moiId).map((membre) => {
          const qui = avatar(membre);
          const autre = suisAdmin && !qui.moi;
          return (
            <ElementListe
              key={membre.utilisateurId}
              hauteur="membre"
              titre={qui.nom}
              gauche={<Avatar {...qui} />}
              droite={
                autre ? (
                  <ActionMembre
                    libelle={choixAdmin ? 'Choisir' : 'Retirer'}
                    nom={qui.nom}
                    couleur={choixAdmin ? 'bleu' : 'erreur'}
                    onPress={() => {
                      demander({ type: choixAdmin ? 'nommer' : 'retirer', membre });
                    }}
                  />
                ) : membre.role === 'ADMIN' ? (
                  <PastilleAdmin />
                ) : undefined
              }
            />
          );
        })}
      </View>
      {choixAdmin ? (
        <Texte variante="detail" couleur="texteSecondaire">
          Choisis dans la liste le membre qui deviendra admin.
        </Texte>
      ) : null}
      {message ? (
        <Texte variante="detail" couleur="erreur" accessibilityRole="alert">
          {message}
        </Texte>
      ) : null}
      <View style={{ flexDirection: 'row', gap: theme.espacements.e10, marginTop: 'auto' }}>
        {suisAdmin && !dernier ? (
          <Bouton
            libelle={choixAdmin ? 'Annuler le transfert' : 'Transférer mon rôle'}
            variante="neutre"
            taille="petit"
            style={{ flex: 1 }}
            onPress={() => {
              setMessage(null);
              setChoixAdmin((avant) => !avant);
            }}
          />
        ) : null}
        <Bouton
          libelle="Quitter le groupe"
          variante="danger"
          taille="petit"
          style={{ flex: 1 }}
          onPress={() => {
            if (suisAdmin && !dernier) {
              setMessage(
                'Pour quitter le groupe, transfère d’abord ton rôle d’admin à un autre membre.',
              );
            } else demander({ type: 'quitter' });
          }}
        />
      </View>
      <Confirmation
        visible={confirmation}
        onFermer={() => {
          setConfirmation(false);
        }}
        {...textesDemande(demande, dernier)}
        action={() => (demande ? agir(demande) : Promise.resolve())}
      />
    </>
  );
}

function textesDemande(demande: Demande | null, dernier: boolean) {
  if (demande?.type === 'retirer') {
    return {
      question: `Retirer ${demande.membre.pseudo} du groupe ?`,
      consequence:
        'Cette personne perdra aussitôt l’accès au groupe ; ses dépenses restent dans les soldes.',
      confirmer: 'Retirer',
    };
  }
  if (demande?.type === 'nommer') {
    return {
      question: `Nommer ${demande.membre.pseudo} admin ?`,
      consequence:
        'Tu deviendras simple membre : seule cette personne pourra ensuite ajouter ou retirer des membres.',
      confirmer: 'Transférer',
      sansPerte: true,
    };
  }
  return {
    question: 'Quitter le groupe ?',
    consequence: dernier
      ? 'Tu es le dernier membre : le groupe et toutes ses données seront supprimés.'
      : 'Tu perdras l’accès au groupe ; tes dépenses restent dans les soldes.',
    confirmer: 'Quitter',
  };
}

function PastilleAdmin() {
  return (
    <View
      style={{
        minHeight: theme.tailles.puceRole,
        paddingHorizontal: theme.espacements.e10,
        borderRadius: theme.rayons.rond,
        backgroundColor: theme.couleurs.encre,
        justifyContent: 'center',
      }}
    >
      <Texte variante="mentionForte" couleur="blanc">
        Admin
      </Texte>
    </View>
  );
}

function ActionMembre({
  libelle,
  nom,
  couleur,
  onPress,
}: {
  libelle: string;
  nom: string;
  couleur: NomCouleur;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${libelle} ${nom}`}
      onPress={onPress}
      style={({ pressed }) => ({
        minHeight: theme.tailles.zoneTactile,
        paddingHorizontal: theme.espacements.e4,
        justifyContent: 'center',
        opacity: pressed ? theme.opacites.appui : 1,
      })}
    >
      <Texte variante="bouton" couleur={couleur}>
        {libelle}
      </Texte>
    </Pressable>
  );
}
