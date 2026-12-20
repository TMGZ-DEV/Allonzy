import { Pressable, View } from 'react-native';

import { Texte } from '../composants';
import { horodatageAffiche } from '../dates';
import { useTheme } from '../theme';

/**
 * État d'un message de l'utilisateur pas encore enregistré par l'API : en cours, échec passager
 * (réseau, serveur : « Réessayer ») ou refus définitif (« Retirer », avec le motif de l'API).
 */
export type EtatEnvoi = 'envoi' | 'echec' | { refus: string };

export interface BulleProps {
  contenu: string;
  /** Instant ISO UTC ; absent tant que le message n'est pas enregistré. */
  creeLe?: string;
  /** Pseudo de l'auteur, affiché au-dessus des messages des autres. */
  auteur: string;
  /** Message de l'utilisateur connecté : à droite, en couleur primaire. */
  moi: boolean;
  etat?: EtatEnvoi;
  onReessayer?: () => void;
  onRetirer?: () => void;
  /** Message enregistré de l'utilisateur : l'appui long propose de le supprimer (T03.3). */
  onAppuiLong?: () => void;
}

/**
 * Bulle de la messagerie (maquette docs/design/maquettes/messagerie.svg) : « Hugo · 18:02 »
 * au-dessus des messages des autres, « 09:43 · Envoyé » sous les siens.
 */
export function Bulle({
  contenu,
  creeLe,
  auteur,
  moi,
  etat,
  onReessayer,
  onRetirer,
  onAppuiLong,
}: BulleProps) {
  const theme = useTheme();
  const heure = creeLe ? horodatageAffiche(creeLe) : '';
  return (
    <Pressable
      style={{ alignItems: moi ? 'flex-end' : 'flex-start', gap: theme.espacements.xs }}
      accessible
      accessibilityLabel={`${moi ? 'Toi' : auteur}${heure ? `, ${heure}` : ''} : ${contenu}`}
      onLongPress={onAppuiLong}
      // Lecteur d'écran : l'appui long devient une action nommée.
      accessibilityActions={onAppuiLong ? [{ name: 'longpress', label: 'Supprimer' }] : undefined}
      onAccessibilityAction={onAppuiLong}
    >
      {!moi && (
        <Texte variante="legende" couleur="texteSecondaire">
          {`${auteur} · ${heure}`}
        </Texte>
      )}
      <View
        style={{
          maxWidth: '80%',
          paddingHorizontal: theme.espacements.m,
          paddingVertical: theme.espacements.s,
          borderRadius: theme.rayons.moyen,
          backgroundColor: moi ? theme.couleurs.primaire : theme.couleurs.surfaceAlt,
          opacity: etat === 'envoi' ? theme.opacites.appui : 1,
        }}
      >
        <Texte variante={moi ? 'corpsFort' : 'corps'} couleur={moi ? 'surPrimaire' : 'texte'}>
          {contenu}
        </Texte>
      </View>
      {moi &&
        (typeof etat === 'object' ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Non envoyé : ${etat.refus} Retirer`}
            onPress={onRetirer}
            hitSlop={theme.espacements.m}
          >
            <Texte variante="legende" couleur="erreur">
              {`Non envoyé : ${etat.refus} · Retirer`}
            </Texte>
          </Pressable>
        ) : etat === 'echec' ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Non envoyé, réessayer"
            onPress={onReessayer}
            hitSlop={theme.espacements.m}
          >
            <Texte variante="legende" couleur="erreur">
              Non envoyé · Réessayer
            </Texte>
          </Pressable>
        ) : (
          <Texte variante="legende" couleur="texteSecondaire">
            {etat === 'envoi' ? 'Envoi…' : `${heure} · Envoyé`}
          </Texte>
        ))}
    </Pressable>
  );
}
