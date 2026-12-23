/* eslint-disable @typescript-eslint/no-deprecated -- `x` et `y` d'un <Rect> SVG : seules les transformations du même nom sont dépréciées. */
import type { ReactNode } from 'react';
import Svg, { Circle, G, Path, Rect } from 'react-native-svg';

import { theme } from '../theme';
import type { NomCouleur } from '../theme';

const COEUR = (
  <Path d="M12 20.5 4.6 13a4.9 4.9 0 0 1 0-6.9 4.8 4.8 0 0 1 6.8 0l.6.6.6-.6a4.8 4.8 0 0 1 6.8 0 4.9 4.9 0 0 1 0 6.9z" />
);

/** Tracés des icônes de la maquette, dans une boîte de 24 × 24. */
const icones = {
  retour: <Path d="M15 6l-6 6 6 6" />,
  suite: <Path d="M9 6l6 6-6 6" />,
  plus: <Path d="M12 5v14M5 12h14" />,
  fleche: <Path d="M5 12h14M13 6l6 6-6 6" />,
  descendant: <Path d="M12 5v14M6 13l6 6 6-6" />,
  montant: <Path d="M12 19V5M6 11l6-6 6 6" />,
  coche: <Path d="M5 12l5 5 9-10" />,
  coeur: COEUR,
  coeurPlein: COEUR,
  loupe: <Path d="M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM16 16l5 5" />,
  fermer: <Path d="M6 6l12 12M18 6 6 18" />,
  deconnexion: <Path d="M10 4H5v16h5M15 8l4 4-4 4M19 12H9" />,
  accueil: <Path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z" />,
  depenses: (
    <Path d="M3 7a2 2 0 0 1 2-2h13v4M3 7v11a2 2 0 0 0 2 2h15V9H5a2 2 0 0 1-2-2zM16 14.5h.01" />
  ),
  messages: <Path d="M21 11.5a8.5 8.5 0 0 1-12.6 7.4L3 21l2.1-5.4A8.5 8.5 0 1 1 21 11.5z" />,
  agenda: (
    <>
      <Rect x={3} y={5} width={18} height={16} rx={2} />
      <Path d="M8 3v4M16 3v4M3 10h18" />
    </>
  ),
  disponibilites: (
    <>
      <Rect x={3} y={5} width={18} height={16} rx={2} />
      <Path d="M8 3v4M16 3v4M3 10h18M8 15l3 3 5-5" />
    </>
  ),
  epingle: (
    <>
      <Path d="M12 21s7-6.2 7-11a7 7 0 0 0-14 0c0 4.8 7 11 7 11z" />
      <Circle cx={12} cy={10} r={2.5} />
    </>
  ),
  crayon: <Path d="M4 20h4L19 9l-4-4L4 16z" />,
  poubelle: <Path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13" />,
  inviter: (
    <>
      <Circle cx={9} cy={8} r={4} />
      <Path d="M2 21a7 7 0 0 1 14 0M19 8v6M16 11h6" />
    </>
  ),
  liste: <Path d="M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01" />,
  listePersonnelle: (
    <>
      <Rect x={4} y={3} width={16} height={18} rx={2} />
      <Path d="M8 9l2 2 4-4M8 16h8" />
    </>
  ),
  photo: (
    <>
      <Rect x={3} y={5} width={18} height={14} rx={2} />
      <Circle cx={9} cy={10} r={1.5} />
      <Path d="M21 16l-5-5-8 8" />
    </>
  ),
  sondage: <Path d="M6 20V10M12 20V4M18 20v-7" />,
  envoyer: <Path d="M21 3 10 14M21 3l-7 18-4-7-7-4z" />,
  telecharger: <Path d="M12 4v11M7 10l5 5 5-5M5 20h14" />,
  voiture: (
    <Path d="M5 11l1.5-4.5A2 2 0 0 1 8.4 5h7.2a2 2 0 0 1 1.9 1.5L19 11M3 16v-3a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v3zM6 16v2M18 16v2" />
  ),
} satisfies Record<string, ReactNode>;

export type NomIcone = keyof typeof icones | 'points';

export interface IconeProps {
  nom: NomIcone;
  couleur?: NomCouleur;
  /** 20 par défaut (barre d'onglets, tuiles), 18 dans un bouton, 14 dans un texte. */
  taille?: 'normale' | 'moyenne' | 'petite';
  /** Épaisseur du trait : 2, ou plus pour les icônes que la maquette appuie. */
  trait?: number;
}

const COTES = {
  normale: theme.tailles.icone,
  moyenne: theme.tailles.iconeMoyenne,
  petite: theme.tailles.iconePetite,
};

/** Icône décorative de la maquette : c'est la commande qui la porte qui a un libellé. */
export function Icone({ nom, couleur = 'encre', taille = 'normale', trait = 2 }: IconeProps) {
  const cote = COTES[taille];
  const teinte = theme.couleurs[couleur];
  return (
    <Svg width={cote} height={cote} viewBox="0 0 24 24" style={{ flexShrink: 0 }}>
      {nom === 'points' ? (
        <G fill={teinte}>
          <Circle cx={5} cy={12} r={1.8} />
          <Circle cx={12} cy={12} r={1.8} />
          <Circle cx={19} cy={12} r={1.8} />
        </G>
      ) : (
        <G
          fill={nom === 'coeurPlein' ? teinte : 'none'}
          stroke={teinte}
          strokeWidth={trait}
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          {icones[nom]}
        </G>
      )}
    </Svg>
  );
}
