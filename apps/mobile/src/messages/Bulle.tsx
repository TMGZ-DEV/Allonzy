import { Image, Pressable, View } from 'react-native';

import { Lien, Texte } from '../composants';
import { horodatageAffiche } from '../dates';
import { theme } from '../theme';

/**
 * État d'un message de l'utilisateur pas encore enregistré par l'API : en cours, échec passager
 * (réseau, serveur : « Réessayer ») ou refus définitif (« Retirer », avec le motif de l'API).
 */
export type EtatEnvoi = 'envoi' | 'echec' | { refus: string };

export interface BulleProps {
  /** Texte du message ; vide pour une photo envoyée sans légende (T03.5). */
  contenu: string;
  /**
   * Photo jointe (T03.5) : URL de lecture, ou fichier local pendant l'envoi. `null` : la photo a été
   * retirée (compte de son auteur supprimé).
   */
  photo?: string | null;
  /** Instant ISO UTC ; absent tant que le message n'est pas enregistré. */
  creeLe?: string;
  /** Pseudo de l'auteur, affiché au-dessus des messages des autres. */
  auteur: string;
  /** Message de l'utilisateur connecté : à droite, en bleu. */
  moi: boolean;
  etat?: EtatEnvoi;
  onReessayer?: () => void;
  onRetirer?: () => void;
  /** Message enregistré de l'utilisateur : l'appui long propose de le supprimer (T03.3). */
  onAppuiLong?: () => void;
  /** Photo enregistrée : la toucher l'ouvre en entier. */
  onOuvrirPhoto?: () => void;
}

/**
 * Bulle de la messagerie (maquette « 12 ») : blanche à gauche sous « Hugo · 18:02 », bleue à droite
 * sous l'heure pour l'utilisateur, en pointillé rouge si l'envoi a échoué. Une photo est un polaroïd dont le
 * texte est la légende manuscrite.
 */
export function Bulle({
  contenu,
  photo,
  creeLe,
  auteur,
  moi,
  etat,
  onReessayer,
  onRetirer,
  onAppuiLong,
  onOuvrirPhoto,
}: BulleProps) {
  const heure = creeLe ? horodatageAffiche(creeLe) : '';
  const texte = photo === null && !contenu ? 'Photo retirée' : contenu;
  const description = photo ? `Photo${contenu ? `, ${contenu}` : ''}` : texte;
  const echec = etat === 'echec' || typeof etat === 'object';
  return (
    <View
      style={{
        alignItems: moi ? 'flex-end' : 'flex-start',
        gap: photo ? theme.espacements.e6 : theme.espacements.e3,
      }}
    >
      <Pressable
        accessible
        accessibilityLabel={`${moi ? 'Toi' : auteur}${heure ? `, ${heure}` : ''} : ${description}${etat === 'envoi' ? ', envoi en cours' : ''}`}
        accessibilityRole={onOuvrirPhoto ? 'button' : undefined}
        accessibilityHint={onOuvrirPhoto ? 'Ouvre la photo en entier.' : undefined}
        onPress={onOuvrirPhoto}
        onLongPress={onAppuiLong}
        // Lecteur d'écran : l'appui long devient une action nommée.
        accessibilityActions={onAppuiLong ? [{ name: 'longpress', label: 'Supprimer' }] : undefined}
        onAccessibilityAction={onAppuiLong}
        style={{
          alignItems: moi ? 'flex-end' : 'flex-start',
          gap: photo ? theme.espacements.e6 : theme.espacements.e3,
          opacity: etat === 'envoi' ? theme.opacites.desactive : 1,
        }}
      >
        {!moi ? (
          <EnTeteMessage auteur={auteur} suite={heure} />
        ) : heure ? (
          <Texte variante="mention" couleur="texteSecondaire">
            {heure}
          </Texte>
        ) : null}
        {photo ? (
          <PhotoMessage uri={photo} legende={contenu} moi={moi} />
        ) : (
          <View
            style={{
              maxWidth: theme.tailles.bulle,
              paddingHorizontal: theme.espacements.e12,
              paddingVertical: echec ? theme.espacements.e8 : theme.tailles.margeBulle,
              borderRadius: theme.rayons.bulle,
              borderBottomLeftRadius: moi ? theme.rayons.bulle : theme.rayons.coin,
              borderBottomRightRadius: moi ? theme.rayons.coin : theme.rayons.bulle,
              backgroundColor: theme.couleurs[echec ? 'transparent' : moi ? 'bleu' : 'blanc'],
              borderWidth: echec ? theme.tailles.contour : 0,
              borderStyle: echec ? 'dashed' : 'solid',
              borderColor: theme.couleurs.erreur,
            }}
          >
            <Texte couleur={photo === null ? 'texteSecondaire' : moi && !echec ? 'blanc' : 'encre'}>
              {texte}
            </Texte>
          </View>
        )}
      </Pressable>
      {echec ? (
        <NonEnvoye
          refus={typeof etat === 'object' ? etat.refus : null}
          onReessayer={onReessayer}
          onRetirer={onRetirer}
        />
      ) : null}
    </View>
  );
}

/** « **Léa** · 09:12 » au-dessus d'un message reçu. */
export function EnTeteMessage({ auteur, suite }: { auteur: string; suite: string }) {
  return (
    <Texte variante="mention" couleur="texteSecondaire">
      <Texte variante="mentionForte">{auteur}</Texte>
      {` · ${suite}`}
    </Texte>
  );
}

function PhotoMessage({ uri, legende, moi }: { uri: string; legende: string; moi: boolean }) {
  return (
    <View
      style={{
        width: theme.tailles.polaroidMessage,
        padding: theme.espacements.e6,
        paddingBottom: legende ? theme.espacements.e2 : theme.espacements.e14,
        backgroundColor: theme.couleurs.blanc,
        boxShadow: theme.ombres.polaroidGrand,
        transform: [{ rotate: moi ? theme.rotations.maPhoto : theme.rotations.photoMessage }],
      }}
    >
      <Image
        testID="photo-message"
        source={{ uri }}
        accessibilityIgnoresInvertColors
        resizeMode="cover"
        style={{
          width: theme.tailles.photoMessage,
          height: theme.tailles.photoMessageHauteur,
          backgroundColor: theme.couleurs.pierre,
        }}
      />
      {legende ? (
        <Texte variante="legendeMessage" style={{ textAlign: 'center' }}>
          {legende}
        </Texte>
      ) : null}
    </View>
  );
}

/** « Non envoyé · Réessayer » ou, sur un refus de l'API, son motif et « Retirer ». */
function NonEnvoye({
  refus,
  onReessayer,
  onRetirer,
}: {
  refus: string | null;
  onReessayer?: () => void;
  onRetirer?: () => void;
}) {
  return (
    <View
      style={{
        maxWidth: theme.tailles.bulle,
        flexDirection: 'row',
        flexWrap: 'wrap',
        justifyContent: 'flex-end',
        alignItems: 'center',
        columnGap: theme.espacements.e4,
      }}
    >
      <Texte variante="detail" couleur="erreur">
        {refus === null ? 'Non envoyé ·' : `Non envoyé : ${refus} ·`}
      </Texte>
      <Lien
        ton="erreur"
        libelle={refus === null ? 'Réessayer' : 'Retirer'}
        annonce={refus === null ? 'Non envoyé, réessayer' : `Non envoyé : ${refus} Retirer`}
        onPress={() => (refus === null ? onReessayer : onRetirer)?.()}
      />
    </View>
  );
}
