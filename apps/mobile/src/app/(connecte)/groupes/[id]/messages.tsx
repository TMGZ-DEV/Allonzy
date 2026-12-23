import { MESSAGE_MAX, type Message, schemaEnvoiMessage } from '@allonzy/shared';
import { randomUUID } from 'expo-crypto';
import * as ImagePicker from 'expo-image-picker';
import { useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Keyboard,
  Platform,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';

import { ErreurClientApi } from '../../../../api';
import {
  BoutonRond,
  Confirmation,
  EviterClavier,
  EtatVide,
  Lien,
  Texte,
  useHautEcran,
} from '../../../../composants';
import {
  EtatRequete,
  messageErreur,
  useAjouterPhotoMessage,
  useEnvoyerMessage,
  useGroupe,
  useMarquerVu,
  useMembres,
  useMessages,
  useMoi,
  useSupprimerMessage,
  useVoterSondage,
} from '../../../../donnees';
import { trierSelection } from '../../../../galerie/preparation';
import { Bulle, type EtatEnvoi } from '../../../../messages/Bulle';
import { CarteSondage } from '../../../../messages/CarteSondage';
import { FormulaireSondage } from '../../../../messages/FormulaireSondage';
import { useGroupeCourant } from '../../../../groupes/courant';
import { PhotoEnGrand } from '../../../../photos/PhotoEnGrand';
import { theme } from '../../../../theme';

/**
 * Message tapé par l'utilisateur, affiché pendant son envoi ou après un échec. `cle` est aussi
 * l'identifiant envoyé à l'API, repris par « Réessayer » : un envoi arrivé dont la réponse
 * s'est perdue n'est pas enregistré deux fois.
 */
interface EnAttente {
  cle: string;
  contenu: string;
  /**
   * Photo choisie (T03.5) : fichier local, montré pendant l'envoi, et son identifiant une fois
   * ajoutée à la galerie (un nouvel essai ne la renvoie pas).
   */
  photo?: { uri: string; photoId?: string };
  etat: EtatEnvoi;
}

/**
 * Échec passager (réseau, serveur, trop de requêtes) : un nouvel essai peut passer. Une autre
 * erreur levée sur le téléphone (photo illisible ou trop lourde) est définitive.
 */
function estPassager(err: unknown): boolean {
  if (err instanceof ErreurClientApi) {
    return err.statut === 0 || err.statut === 429 || err.statut >= 500;
  }
  return !(err instanceof Error);
}

type ElementConversation =
  { type: 'message'; message: Message } | { type: 'attente'; attente: EnAttente };

/** Vote en cours ou refusé, sur un seul sondage à la fois. */
interface EtatVote {
  messageId: string;
  enCours: boolean;
  erreur?: string;
}

/** Chargement des messages plus anciens, déclenché en remontant la conversation (T03.2). */
interface Historique {
  /** D'autres messages précèdent ceux affichés. */
  aSuivre: boolean;
  enCours: boolean;
  enEchec: boolean;
  charger: () => void;
}

/**
 * Onglet Messages du groupe (T03.1, T03.2) : la conversation, les nouveaux messages en bas et
 * en direct (salon du groupe rejoint par les onglets), les plus anciens chargés en remontant,
 * puis la zone de saisie. Un message qui n'a pas pu partir reste affiché avec « Réessayer ».
 * « Sondage » (T03.4) remplace la conversation par le formulaire de création ; les sondages s'y
 * affichent en cartes où chacun vote, et leurs résultats se mettent à jour en direct.
 * Toucher une photo l'ouvre en entier. Appui long sur un de ses messages (T03.3) : confirmation, puis retrait pour tout le groupe. Afficher l'onglet remet les non lus à zéro.
 */
export default function OngletMessages() {
  const id = useGroupeCourant();
  const haut = useHautEcran();
  // Le texte indicatif de la maquette ne tient pas sur une ligne d'un petit téléphone.
  const etroit = useWindowDimensions().width < theme.tailles.ecranEtroit;
  const groupe = useGroupe(id);
  const nombreMembres = useMembres(id).data?.length;
  const messages = useMessages(id);
  const moiId = useMoi().data?.id;
  const { mutateAsync: envoyerMessage } = useEnvoyerMessage(id);
  const { mutateAsync: ajouterPhoto } = useAjouterPhotoMessage(id);
  /** Photo refusée avant l'envoi (format, taille), avec le motif. */
  const [refusPhoto, setRefusPhoto] = useState<string>();
  const { mutate: voterSondage } = useVoterSondage(id);
  const { mutateAsync: supprimerMessage } = useSupprimerMessage(id);
  /** Message de l'utilisateur dont la suppression est demandée (T03.3). */
  const [aRetirer, setARetirer] = useState<string | null>(null);
  const { mutate: marquerVu } = useMarquerVu(id);
  const [saisie, setSaisie] = useState('');
  const [creationSondage, setCreationSondage] = useState(false);
  /**
   * Dernier essai de publication du sondage : un nouvel essai identique reprend son identifiant
   * (pas de double si la réponse s'est perdue) ; un sondage corrigé en prend un nouveau.
   */
  const essaiSondage = useRef<{ id: string; signature: string } | null>(null);
  const [vote, setVote] = useState<EtatVote | null>(null);
  const [enAttente, setEnAttente] = useState<EnAttente[]>([]);
  // Onglet affiché : la conversation est lue, à l'ouverture puis à chaque nouveau message.
  const dernierId = messages.data?.messages.at(-1)?.id;
  useFocusEffect(
    useCallback(() => {
      if (dernierId) marquerVu('messages');
    }, [dernierId, marquerVu]),
  );
  const { hasNextPage, isFetchingNextPage, isFetchNextPageError, fetchNextPage } = messages;
  const historique: Historique = {
    aSuivre: hasNextPage,
    enCours: isFetchingNextPage,
    enEchec: isFetchNextPageError,
    charger: () => {
      if (hasNextPage && !isFetchingNextPage) void fetchNextPage();
    },
  };

  const changerEtat = useCallback((cle: string, etat: EtatEnvoi | null) => {
    setEnAttente((liste) =>
      etat === null
        ? liste.filter((e) => e.cle !== cle)
        : liste.map((e) => (e.cle === cle ? { ...e, etat } : e)),
    );
  }, []);

  const envoyer = useCallback(
    (attente: EnAttente) => {
      const { cle, contenu } = attente;
      // Une promesse par envoi : plusieurs messages peuvent partir à la suite.
      const envoi = async () => {
        let photoId = attente.photo?.photoId;
        if (attente.photo && !photoId) {
          const uri = attente.photo.uri;
          photoId = await ajouterPhoto(uri);
          // Photo déjà dans la galerie : un nouvel essai n'envoie plus que le message.
          setEnAttente((liste) =>
            liste.map((e) => (e.cle === cle ? { ...e, photo: { uri, photoId } } : e)),
          );
        }
        await envoyerMessage({ id: cle, contenu, photoId });
      };
      envoi()
        .then(() => {
          changerEtat(cle, null);
        })
        .catch((err: unknown) => {
          // Réseau, serveur ou trop de requêtes : un nouvel essai peut passer. Sinon (message ou
          // photo refusés, membre retiré…), réessayer échouerait toujours : on propose de retirer.
          changerEtat(
            cle,
            estPassager(err) ? 'echec' : { refus: err instanceof Error ? err.message : '' },
          );
        });
    },
    [envoyerMessage, ajouterPhoto, changerEtat],
  );

  const lu = schemaEnvoiMessage.safeParse({ contenu: saisie });
  const soumettre = () => {
    if (!lu.success) return;
    const cle = randomUUID();
    setEnAttente((liste) => [...liste, { cle, contenu: lu.data.contenu, etat: 'envoi' }]);
    setSaisie('');
    setRefusPhoto(undefined);
    envoyer({ cle, contenu: lu.data.contenu, etat: 'envoi' });
  };

  /**
   * Photo de la messagerie (T03.5) : une seule, choisie dans la photothèque puis envoyée aussitôt,
   * sans texte. JPG, PNG ou HEIC de 10 Mo au plus ; sinon le motif s'affiche sous la saisie.
   */
  const choisirPhoto = async () => {
    setRefusPhoto(undefined);
    const choix = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsMultipleSelection: false,
      // iOS : le HEIC arrive déjà converti en JPEG quand c'est possible.
      preferredAssetRepresentationMode:
        ImagePicker.UIImagePickerPreferredAssetRepresentationMode.Compatible,
      exif: false,
      quality: 1,
    });
    if (choix.canceled) return;
    const { acceptees, refus } = trierSelection(choix.assets.slice(0, 1));
    const [acceptee] = acceptees;
    if (!acceptee) {
      setRefusPhoto(refus[0] ? `Photo refusée : ${refus[0].message}` : undefined);
      return;
    }
    const attente: EnAttente = {
      cle: randomUUID(),
      contenu: '',
      photo: { uri: acceptee.photo.uri },
      etat: 'envoi',
    };
    setEnAttente((liste) => [...liste, attente]);
    envoyer(attente);
  };

  const reessayer = (attente: EnAttente) => {
    changerEtat(attente.cle, 'envoi');
    envoyer({ ...attente, etat: 'envoi' });
  };

  const voter = useCallback(
    (messageId: string, optionId: string) => {
      setVote({ messageId, enCours: true });
      voterSondage(
        { messageId, optionId },
        {
          onSuccess: () => {
            setVote(null);
          },
          onError: (err) => {
            setVote({ messageId, enCours: false, erreur: messageErreur(err) });
          },
        },
      );
    },
    [voterSondage],
  );

  const publierSondage = async (sondage: { contenu: string; options: string[] }) => {
    const signature = JSON.stringify(sondage);
    if (essaiSondage.current?.signature !== signature) {
      essaiSondage.current = { id: randomUUID(), signature };
    }
    try {
      await envoyerMessage({ id: essaiSondage.current.id, ...sondage });
    } catch (err) {
      throw new Error(messageErreur(err));
    }
    essaiSondage.current = null;
    setCreationSondage(false);
  };

  if (creationSondage) {
    return (
      <EviterClavier haut={haut}>
        <FormulaireSondage
          onPublier={publierSondage}
          onAnnuler={() => {
            essaiSondage.current = null;
            setCreationSondage(false);
          }}
        />
      </EviterClavier>
    );
  }

  /** Abandonne un message refusé ; son texte revient dans la zone de saisie si elle est vide. */
  const retirer = (attente: EnAttente) => {
    changerEtat(attente.cle, null);
    setSaisie((actuelle) => actuelle || attente.contenu);
  };

  return (
    <EviterClavier>
      <View
        style={{
          flexDirection: 'row',
          justifyContent: 'space-between',
          alignItems: 'flex-end',
          gap: theme.espacements.e4,
          paddingTop: haut,
          paddingHorizontal: theme.tailles.margeEcran,
          paddingBottom: theme.espacements.e10,
        }}
      >
        <Texte variante="titreMessages" accessibilityRole="header">
          Messages
        </Texte>
        <Texte
          variante="detail"
          couleur="texteSecondaire"
          numberOfLines={1}
          style={{ flexShrink: 1, paddingBottom: theme.espacements.e4 }}
        >
          {[
            groupe?.nom,
            nombreMembres === undefined
              ? undefined
              : `${String(nombreMembres)} ${nombreMembres > 1 ? 'membres' : 'membre'}`,
          ]
            .filter(Boolean)
            .join(' · ')}
        </Texte>
      </View>
      <View style={{ flex: 1 }}>
        <EtatRequete requete={messages}>
          {({ messages: liste }) =>
            liste.length === 0 && enAttente.length === 0 ? (
              <View style={{ padding: theme.tailles.margeEcran }}>
                <EtatVide titre="Aucun message" message="Lance la conversation !" />
              </View>
            ) : (
              <Conversation
                messages={liste}
                enAttente={enAttente}
                historique={historique}
                moiId={moiId}
                vote={vote}
                onVoter={voter}
                onDemanderRetrait={setARetirer}
                onReessayer={reessayer}
                onRetirer={retirer}
              />
            )
          }
        </EtatRequete>
      </View>
      {refusPhoto ? (
        <Texte
          variante="detail"
          couleur="erreur"
          accessibilityRole="alert"
          style={{ paddingHorizontal: theme.tailles.margeEcran }}
        >
          {refusPhoto}
        </Texte>
      ) : null}
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'flex-end',
          gap: theme.espacements.e6,
          paddingTop: theme.espacements.e10,
          paddingHorizontal: theme.tailles.margeEcran,
        }}
      >
        <BoutonRond
          icone="photo"
          annonce="Photo"
          tailleIcone="normale"
          onPress={() => {
            void choisirPhoto();
          }}
        />
        <BoutonRond
          icone="sondage"
          annonce="Sondage"
          tailleIcone="normale"
          trait={2.5}
          onPress={() => {
            setCreationSondage(true);
          }}
        />
        <TextInput
          accessibilityLabel="Écrire un message"
          placeholder={etroit ? 'Message…' : 'Écrire un message…'}
          placeholderTextColor={theme.couleurs.texteSecondaire}
          maxFontSizeMultiplier={theme.echelleTexteMax}
          value={saisie}
          onChangeText={setSaisie}
          // L'API refuse au-delà : la saisie s'arrête à la limite.
          maxLength={MESSAGE_MAX}
          multiline
          // Web : la zone de saisie prendrait deux lignes d'office.
          {...(Platform.OS === 'web' ? { rows: 1 } : {})}
          style={{
            flex: 1,
            fontFamily: theme.typographie.corps.fontFamily,
            fontSize: theme.typographie.corps.fontSize,
            minHeight: theme.tailles.zoneTactile,
            maxHeight: theme.tailles.saisieMax,
            paddingHorizontal: theme.espacements.e16,
            paddingVertical: theme.espacements.e12,
            borderRadius: theme.rayons.onglet,
            backgroundColor: theme.couleurs.blanc,
            color: theme.couleurs.encre,
          }}
        />
        <BoutonRond
          icone="envoyer"
          annonce="Envoyer"
          fond="encre"
          couleur="blanc"
          inerte={!lu.success}
          onPress={soumettre}
        />
      </View>
      <Confirmation
        visible={aRetirer !== null}
        onFermer={() => {
          setARetirer(null);
        }}
        question="Supprimer ce message ?"
        consequence="Il disparaîtra pour tout le groupe."
        action={() => (aRetirer ? supprimerMessage(aRetirer) : Promise.resolve())}
      />
    </EviterClavier>
  );
}

interface ConversationProps {
  messages: Message[];
  enAttente: EnAttente[];
  historique: Historique;
  moiId: string | undefined;
  vote: EtatVote | null;
  onVoter: (messageId: string, optionId: string) => void;
  onDemanderRetrait: (messageId: string) => void;
  onReessayer: (attente: EnAttente) => void;
  onRetirer: (attente: EnAttente) => void;
}

/**
 * Liste inversée : elle s'ouvre sur les derniers messages, les nouveaux arrivent en bas et les
 * plus anciens se chargent en haut, quand on approche du début de ceux affichés.
 */
function Conversation({
  messages,
  enAttente,
  historique,
  moiId,
  vote,
  onVoter,
  onDemanderRetrait,
  onReessayer,
  onRetirer,
}: ConversationProps) {
  /** Message de l'utilisateur : l'appui long demande sa suppression. */
  const demander = (message: Message) =>
    message.auteur.utilisateurId === moiId
      ? () => {
          onDemanderRetrait(message.id);
        }
      : undefined;
  const elements = useMemo<ElementConversation[]>(() => {
    // Le temps réel peut livrer le message avant la réponse de l'envoi : pas de double bulle.
    const recus = new Set(messages.map((m) => m.id));
    return [
      ...messages.map((message): ElementConversation => ({ type: 'message', message })),
      ...enAttente
        .filter((attente) => !recus.has(attente.cle))
        .map((attente): ElementConversation => ({ type: 'attente', attente })),
    ].reverse();
  }, [messages, enAttente]);
  const [ouverteId, setOuverteId] = useState<string>();
  // Retrouvée dans la conversation : elle se ferme si son message est retiré entre-temps.
  const ouverte = messages.find((m) => m.id === ouverteId);
  return (
    <>
      <FlatList
        testID="conversation"
        inverted
        data={elements}
        keyExtractor={(e) => (e.type === 'message' ? e.message.id : e.attente.cle)}
        contentContainerStyle={{
          paddingHorizontal: theme.tailles.margeEcran,
          // Place de l'ombre et du coin penché d'une photo, en bas de la liste.
          paddingVertical: theme.espacements.e6,
          gap: theme.espacements.e10,
        }}
        keyboardShouldPersistTaps="handled"
        onEndReached={historique.enEchec ? undefined : historique.charger}
        onEndReachedThreshold={0.5}
        // Liste inversée : le pied s'affiche en haut, au-dessus du plus ancien message.
        ListFooterComponent={<DebutConversation historique={historique} />}
        // Un vote change l'état affiché : la liste doit se redessiner.
        extraData={vote}
        renderItem={({ item }) =>
          item.type === 'message' && item.message.sondage ? (
            <CarteSondage
              message={{ ...item.message, sondage: item.message.sondage }}
              moiId={moiId}
              enCours={vote?.messageId === item.message.id && vote.enCours}
              erreur={vote?.messageId === item.message.id ? vote.erreur : undefined}
              onVoter={(optionId) => {
                onVoter(item.message.id, optionId);
              }}
              onAppuiLong={demander(item.message)}
            />
          ) : item.type === 'message' ? (
            <Bulle
              contenu={item.message.contenu}
              photo={item.message.photo?.url ?? (item.message.contenu ? undefined : null)}
              creeLe={item.message.creeLe}
              auteur={item.message.auteur.pseudo}
              moi={item.message.auteur.utilisateurId === moiId}
              onAppuiLong={demander(item.message)}
              onOuvrirPhoto={
                item.message.photo
                  ? () => {
                      // Sinon le clavier resterait ouvert derrière la photo.
                      Keyboard.dismiss();
                      setOuverteId(item.message.id);
                    }
                  : undefined
              }
            />
          ) : (
            <Bulle
              contenu={item.attente.contenu}
              photo={item.attente.photo?.uri}
              auteur=""
              moi
              etat={item.attente.etat}
              onReessayer={() => {
                onReessayer(item.attente);
              }}
              onRetirer={() => {
                onRetirer(item.attente);
              }}
            />
          )
        }
      />
      <PhotoEnGrand
        photo={
          ouverte?.photo
            ? {
                url: ouverte.photo.url,
                auteur: ouverte.auteur.utilisateurId === moiId ? 'toi' : ouverte.auteur.pseudo,
                creeLe: ouverte.creeLe,
              }
            : undefined
        }
        fermer={() => {
          setOuverteId(undefined);
        }}
      />
    </>
  );
}

/** Haut de la conversation : charger les plus anciens, chargement, échec avec « Réessayer » ; rien au début. */
function DebutConversation({ historique }: { historique: Historique }) {
  if (historique.enCours) {
    return (
      <ActivityIndicator
        color={theme.couleurs.encre}
        accessibilityLabel="Chargement des anciens messages"
      />
    );
  }
  if (historique.enEchec) {
    return (
      <View style={{ alignItems: 'center' }}>
        <Texte couleur="texteSecondaire">Les anciens messages n’ont pas pu être chargés.</Texte>
        <Lien libelle="Réessayer" onPress={historique.charger} />
      </View>
    );
  }
  // Le défilement charge seul ; le lien sert aussi au lecteur d'écran, qui ne fait pas défiler.
  if (historique.aSuivre) {
    return (
      <View style={{ alignItems: 'center' }}>
        <Lien libelle="Messages précédents" onPress={historique.charger} />
      </View>
    );
  }
  return null;
}
