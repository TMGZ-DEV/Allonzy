import { Pressable, View } from 'react-native';

import { Texte } from '../composants';
import { horodatageAffiche } from '../dates';
import { useTheme } from '../theme';

/** État d'un message de l'utilisateur pas encore enregistré par l'API. */
export type EtatEnvoi = 'envoi' | 'echec';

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
}

/**
 * Bulle de la messagerie (maquette docs/design/maquettes/messagerie.svg) : « Hugo · 18:02 »
 * au-dessus des messages des autres, « 09:43 · Envoyé » sous les siens.
 */
export function Bulle({ contenu, creeLe, auteur, moi, etat, onReessayer }: BulleProps) {
  const theme = useTheme();
  const heure = creeLe ? horodatageAffiche(creeLe) : '';
  return (
    <View
      style={{ alignItems: moi ? 'flex-end' : 'flex-start', gap: theme.espacements.xs }}
      accessible
      accessibilityLabel={`${moi ? 'Toi' : auteur}${heure ? `, ${heure}` : ''} : ${contenu}`}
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
        (etat === 'echec' ? (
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
    </View>
  );
}
