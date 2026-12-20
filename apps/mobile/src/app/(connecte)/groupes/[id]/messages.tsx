import { MESSAGE_MAX, type Message, schemaEnvoiMessage } from '@allonzy/shared';
import { randomUUID } from 'expo-crypto';
import { useLocalSearchParams } from 'expo-router';
import { type ReactElement, useCallback, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  KeyboardAvoidingView,
  Platform,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ErreurClientApi } from '../../../../api';
import { Bouton, EtatVide, Lien, Texte } from '../../../../composants';
import {
  EtatRequete,
  messageErreur,
  useEnvoyerMessage,
  useMessages,
  useMoi,
  useSupprimerMessage,
  useVoterSondage,
} from '../../../../donnees';
import { Bulle, type EtatEnvoi } from '../../../../messages/Bulle';
import { CarteSondage } from '../../../../messages/CarteSondage';
import { ConfirmationRetrait } from '../../../../messages/ConfirmationRetrait';
import { FormulaireSondage } from '../../../../messages/FormulaireSondage';
import { useTheme } from '../../../../theme';

/**
 * Message tapé par l'utilisateur, affiché pendant son envoi ou après un échec. `cle` est aussi
 * l'identifiant envoyé à l'API, repris par « Réessayer » : un envoi arrivé dont la réponse
 * s'est perdue n'est pas enregistré deux fois.
 */
interface EnAttente {
  cle: string;
  contenu: string;
  etat: EtatEnvoi;
}

type ElementConversation =
  { type: 'message'; message: Message } | { type: 'attente'; attente: EnAttente };

/** Vote en cours ou refusé, sur un seul sondage à la fois. */
interface EtatVote {
  messageId: string;
  enCours: boolean;
  erreur?: string;
}

/** Message de l'utilisateur dont la suppression est demandée (T03.3), un seul à la fois. */
interface EtatRetrait {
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
 * Appui long sur un de ses messages (T03.3) : confirmation, puis retrait pour tout le groupe.
 */
export default function OngletMessages() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const theme = useTheme();
  const zones = useSafeAreaInsets();
  const messages = useMessages(id);
  const moiId = useMoi().data?.id;
  const { mutateAsync: envoyerMessage } = useEnvoyerMessage(id);
  const { mutate: voterSondage } = useVoterSondage(id);
  const { mutate: supprimerMessage } = useSupprimerMessage(id);
  const [retrait, setRetrait] = useState<EtatRetrait | null>(null);
  const [saisie, setSaisie] = useState('');
  const [creationSondage, setCreationSondage] = useState(false);
  /**
   * Dernier essai de publication du sondage : un nouvel essai identique reprend son identifiant
   * (pas de double si la réponse s'est perdue) ; un sondage corrigé en prend un nouveau.
   */
  const essaiSondage = useRef<{ id: string; signature: string } | null>(null);
  const [vote, setVote] = useState<EtatVote | null>(null);
  const [enAttente, setEnAttente] = useState<EnAttente[]>([]);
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
    (contenu: string, cle: string) => {
      // Une promesse par envoi : plusieurs messages peuvent partir à la suite.
      envoyerMessage({ id: cle, contenu })
        .then(() => {
          changerEtat(cle, null);
        })
        .catch((err: unknown) => {
          // Réseau, serveur ou trop de requêtes : un nouvel essai peut passer. Sinon (message
          // refusé, membre retiré…), réessayer échouerait toujours : on propose de retirer.
          const passager =
            !(err instanceof ErreurClientApi) ||
            err.statut === 0 ||
            err.statut === 429 ||
            err.statut >= 500;
          changerEtat(cle, passager ? 'echec' : { refus: err.message });
        });
    },
    [envoyerMessage, changerEtat],
  );

  const lu = schemaEnvoiMessage.safeParse({ contenu: saisie });
  const soumettre = () => {
    if (!lu.success) return;
    const cle = randomUUID();
    setEnAttente((liste) => [...liste, { cle, contenu: lu.data.contenu, etat: 'envoi' }]);
    setSaisie('');
    envoyer(lu.data.contenu, cle);
  };

  const reessayer = (attente: EnAttente) => {
    changerEtat(attente.cle, 'envoi');
    envoyer(attente.contenu, attente.cle);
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

  const confirmerRetrait = useCallback(
    (messageId: string) => {
      setRetrait({ messageId, enCours: true });
      supprimerMessage(messageId, {
        // Réussite : le message quitte la conversation en cache, la confirmation avec lui.
        // Une autre confirmation ouverte entre-temps reste ouverte.
        onSuccess: () => {
          setRetrait((r) => (r?.messageId === messageId ? null : r));
        },
        onError: (err) => {
          setRetrait((r) =>
            r?.messageId === messageId
              ? { messageId, enCours: false, erreur: messageErreur(err) }
              : r,
          );
        },
      });
    },
    [supprimerMessage],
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
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={{ flex: 1, backgroundColor: theme.couleurs.fond, paddingTop: zones.top }}
      >
        <FormulaireSondage
          onPublier={publierSondage}
          onAnnuler={() => {
            essaiSondage.current = null;
            setCreationSondage(false);
          }}
        />
      </KeyboardAvoidingView>
    );
  }

  /** Abandonne un message refusé ; son texte revient dans la zone de saisie si elle est vide. */
  const retirer = (attente: EnAttente) => {
    changerEtat(attente.cle, null);
    setSaisie((actuelle) => actuelle || attente.contenu);
  };

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      style={{ flex: 1, backgroundColor: theme.couleurs.fond }}
    >
      <View
        style={{
          paddingTop: zones.top + theme.tailles.margeEcran,
          paddingHorizontal: theme.tailles.margeEcran,
          paddingBottom: theme.espacements.s,
        }}
      >
        <Texte variante="titreEcran">Messages</Texte>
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
                retrait={retrait}
                onDemanderRetrait={(messageId) => {
                  setRetrait({ messageId, enCours: false });
                }}
                onConfirmerRetrait={confirmerRetrait}
                onAnnulerRetrait={() => {
                  setRetrait(null);
                }}
                onReessayer={reessayer}
                onRetirer={retirer}
              />
            )
          }
        </EtatRequete>
      </View>
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'flex-end',
          gap: theme.espacements.s,
          padding: theme.espacements.m,
          backgroundColor: theme.couleurs.surface,
          borderTopWidth: theme.tailles.traitFin,
          borderTopColor: theme.couleurs.bordure,
        }}
      >
        <TextInput
          accessibilityLabel="Écrire un message"
          placeholder="Écrire un message…"
          placeholderTextColor={theme.couleurs.texteSecondaire}
          maxFontSizeMultiplier={theme.echelleTexteMax}
          value={saisie}
          onChangeText={setSaisie}
          // L'API refuse au-delà : la saisie s'arrête à la limite.
          maxLength={MESSAGE_MAX}
          multiline
          style={[
            theme.typographie.corps,
            {
              flex: 1,
              minHeight: theme.tailles.hauteurCommande,
              paddingHorizontal: theme.espacements.m,
              paddingVertical: theme.espacements.m,
              borderRadius: theme.rayons.petit,
              borderWidth: theme.tailles.traitFin,
              borderColor: theme.couleurs.bordureChamp,
              backgroundColor: theme.couleurs.surface,
              color: theme.couleurs.texte,
            },
          ]}
        />
        {/* shortcut: libellés en attendant les icônes Lucide de la maquette. */}
        <Bouton
          libelle="Sondage"
          variante="contour"
          onPress={() => {
            setCreationSondage(true);
          }}
        />
        <Bouton libelle="Envoyer" onPress={soumettre} desactive={!lu.success} />
      </View>
    </KeyboardAvoidingView>
  );
}

interface ConversationProps {
  messages: Message[];
  enAttente: EnAttente[];
  historique: Historique;
  moiId: string | undefined;
  vote: EtatVote | null;
  onVoter: (messageId: string, optionId: string) => void;
  retrait: EtatRetrait | null;
  onDemanderRetrait: (messageId: string) => void;
  onConfirmerRetrait: (messageId: string) => void;
  onAnnulerRetrait: () => void;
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
  retrait,
  onDemanderRetrait,
  onConfirmerRetrait,
  onAnnulerRetrait,
  onReessayer,
  onRetirer,
}: ConversationProps) {
  const theme = useTheme();
  const etat = useMemo(() => ({ vote, retrait }), [vote, retrait]);
  /** Message de l'utilisateur : l'appui long ouvre la confirmation de suppression dessous. */
  const avecRetrait = (message: Message, contenu: ReactElement) => {
    if (message.auteur.utilisateurId !== moiId) return contenu;
    return retrait?.messageId === message.id ? (
      <View style={{ gap: theme.espacements.s }}>
        {contenu}
        <ConfirmationRetrait
          enCours={retrait.enCours}
          erreur={retrait.erreur}
          onConfirmer={() => {
            onConfirmerRetrait(message.id);
          }}
          onAnnuler={onAnnulerRetrait}
        />
      </View>
    ) : (
      contenu
    );
  };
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
  return (
    <FlatList
      testID="conversation"
      inverted
      data={elements}
      keyExtractor={(e) => (e.type === 'message' ? e.message.id : e.attente.cle)}
      contentContainerStyle={{ padding: theme.tailles.margeEcran, gap: theme.espacements.m }}
      keyboardShouldPersistTaps="handled"
      onEndReached={historique.enEchec ? undefined : historique.charger}
      onEndReachedThreshold={0.5}
      // Liste inversée : le pied s'affiche en haut, au-dessus du plus ancien message.
      ListFooterComponent={<DebutConversation historique={historique} />}
      // Un vote ou une suppression change l'état affiché : la liste doit se redessiner.
      extraData={etat}
      renderItem={({ item }) =>
        item.type === 'message' && item.message.sondage ? (
          avecRetrait(
            item.message,
            <CarteSondage
              message={{ ...item.message, sondage: item.message.sondage }}
              moiId={moiId}
              enCours={vote?.messageId === item.message.id && vote.enCours}
              erreur={vote?.messageId === item.message.id ? vote.erreur : undefined}
              onVoter={(optionId) => {
                onVoter(item.message.id, optionId);
              }}
              onAppuiLong={demander(item.message)}
            />,
          )
        ) : item.type === 'message' ? (
          avecRetrait(
            item.message,
            <Bulle
              contenu={item.message.contenu}
              creeLe={item.message.creeLe}
              auteur={item.message.auteur.pseudo}
              moi={item.message.auteur.utilisateurId === moiId}
              onAppuiLong={demander(item.message)}
            />,
          )
        ) : (
          <Bulle
            contenu={item.attente.contenu}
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
  );
}

/** Haut de la conversation : charger les plus anciens, chargement, échec avec « Réessayer », ou début. */
function DebutConversation({ historique }: { historique: Historique }) {
  const theme = useTheme();
  if (historique.enCours) {
    return (
      <ActivityIndicator
        color={theme.couleurs.primaire}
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
  return (
    <Texte couleur="texteSecondaire" style={{ textAlign: 'center' }}>
      Début de la conversation
    </Texte>
  );
}
