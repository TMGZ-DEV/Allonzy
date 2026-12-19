import { MESSAGE_MAX, type Message, schemaEnvoiMessage } from '@allonzy/shared';
import { randomUUID } from 'expo-crypto';
import { useLocalSearchParams } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { FlatList, KeyboardAvoidingView, Platform, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ErreurClientApi } from '../../../../api';
import { Bouton, EtatVide, Texte } from '../../../../composants';
import { EtatRequete, useEnvoyerMessage, useMessages, useMoi } from '../../../../donnees';
import { Bulle, type EtatEnvoi } from '../../../../messages/Bulle';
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

/**
 * Onglet Messages du groupe (T03.1) : la conversation, les nouveaux messages en bas et en
 * direct (salon du groupe rejoint par les onglets), puis la zone de saisie. Un message qui
 * n'a pas pu partir reste affiché avec « Réessayer ».
 */
export default function OngletMessages() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const theme = useTheme();
  const zones = useSafeAreaInsets();
  const messages = useMessages(id);
  const moiId = useMoi().data?.id;
  const { mutateAsync: envoyerMessage } = useEnvoyerMessage(id);
  const [saisie, setSaisie] = useState('');
  const [enAttente, setEnAttente] = useState<EnAttente[]>([]);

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
                moiId={moiId}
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
        {/* shortcut: libellé « Envoyer » en attendant l'icône Lucide de la maquette. */}
        <Bouton libelle="Envoyer" onPress={soumettre} desactive={!lu.success} />
      </View>
    </KeyboardAvoidingView>
  );
}

interface ConversationProps {
  messages: Message[];
  enAttente: EnAttente[];
  moiId: string | undefined;
  onReessayer: (attente: EnAttente) => void;
  onRetirer: (attente: EnAttente) => void;
}

/** Liste inversée : elle s'ouvre sur les derniers messages, et les nouveaux arrivent en bas. */
function Conversation({ messages, enAttente, moiId, onReessayer, onRetirer }: ConversationProps) {
  const theme = useTheme();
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
      inverted
      data={elements}
      keyExtractor={(e) => (e.type === 'message' ? e.message.id : e.attente.cle)}
      contentContainerStyle={{ padding: theme.tailles.margeEcran, gap: theme.espacements.m }}
      keyboardShouldPersistTaps="handled"
      renderItem={({ item }) =>
        item.type === 'message' ? (
          <Bulle
            contenu={item.message.contenu}
            creeLe={item.message.creeLe}
            auteur={item.message.auteur.pseudo}
            moi={item.message.auteur.utilisateurId === moiId}
          />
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
