import { View } from 'react-native';

import { theme } from '../theme';
import type { CouleurMembre, NomCouleur } from '../theme';
import { Texte } from './Texte';

/** Initiale d'un nom, en majuscule (« ? » si vide). */
export function initiale(nom: string): string {
  return (Array.from(nom.trim())[0] ?? '?').toLocaleUpperCase('fr-FR');
}

/** Membre à dessiner : « Toi » à l'encre pour l'utilisateur connecté, sinon sa couleur. */
export interface MembreAvatar {
  nom: string;
  couleur: CouleurMembre;
  moi: boolean;
}

const COTES = {
  mini: theme.tailles.avatarMini,
  normal: theme.tailles.avatar,
  ligne: theme.tailles.avatarLigne,
};

export interface AvatarProps extends MembreAvatar {
  taille?: keyof typeof COTES;
}

/** Avatar rond : initiale sur la couleur du membre, ou « Toi » en blanc sur noir. */
export function Avatar({ nom, couleur, moi, taille = 'normal' }: AvatarProps) {
  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={moi ? 'Toi' : nom}
      style={{
        width: COTES[taille],
        height: COTES[taille],
        borderRadius: theme.rayons.rond,
        backgroundColor: theme.couleurs[moi ? 'encre' : couleur],
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Texte
        variante="mentionForte"
        couleur={moi ? 'blanc' : 'encre'}
        maxFontSizeMultiplier={1}
        importantForAccessibility="no"
      >
        {moi ? 'Toi' : initiale(nom)}
      </Texte>
    </View>
  );
}

/** Nombre d'avatars montrés avant « +n ». */
const PILE_MAX = 5;

export interface PileAvatarsProps {
  membres: readonly MembreAvatar[];
  /** Couleur du fond sur lequel la pile est posée : c'est celle du liseré. */
  fond: NomCouleur;
}

/** Avatars qui se chevauchent, l'utilisateur en dernier. */
export function PileAvatars({ membres, fond }: PileAvatarsProps) {
  const ordonnes = [...membres.filter((m) => !m.moi), ...membres.filter((m) => m.moi)];
  const enTrop = ordonnes.length - PILE_MAX;
  const montres =
    enTrop > 0 ? [...ordonnes.slice(0, PILE_MAX - 2), ...ordonnes.slice(-1)] : ordonnes;
  const cadre = {
    borderWidth: theme.tailles.traitEpais,
    borderColor: theme.couleurs[fond],
    borderRadius: theme.rayons.rond,
    width: theme.tailles.avatar,
    height: theme.tailles.avatar,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
  };
  return (
    <View
      accessible
      accessibilityLabel={`${String(membres.length)} ${membres.length > 1 ? 'membres' : 'membre'}`}
      style={{ flexDirection: 'row' }}
    >
      {montres.map((membre, i) => (
        <View
          key={`${membre.nom}-${String(i)}`}
          style={[
            cadre,
            {
              marginLeft: i > 0 ? theme.tailles.chevauchement : 0,
              backgroundColor: theme.couleurs[membre.moi ? 'encre' : membre.couleur],
            },
          ]}
        >
          <Texte
            variante="mentionForte"
            couleur={membre.moi ? 'blanc' : 'encre'}
            maxFontSizeMultiplier={1}
          >
            {membre.moi ? 'Toi' : initiale(membre.nom)}
          </Texte>
        </View>
      ))}
      {enTrop > 0 ? (
        <View
          style={[
            cadre,
            {
              marginLeft: theme.tailles.chevauchement,
              backgroundColor: theme.couleurs.pierre,
            },
          ]}
        >
          <Texte variante="mentionForte" maxFontSizeMultiplier={1}>
            {`+${String(enTrop + 1)}`}
          </Texte>
        </View>
      ) : null}
    </View>
  );
}
