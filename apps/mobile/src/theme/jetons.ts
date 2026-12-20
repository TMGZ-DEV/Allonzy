/**
 * Jetons du thème, repris tels quels de docs/design/identite.md (T12.1).
 * Seul endroit de l'application où une couleur ou une taille est écrite en chiffres.
 */

export type NomCouleur =
  | 'primaire'
  | 'surPrimaire'
  | 'secondaire'
  | 'surSecondaire'
  | 'succes'
  | 'erreur'
  | 'alerte'
  | 'surEtat'
  | 'fond'
  | 'surface'
  | 'surfaceAlt'
  | 'texte'
  | 'texteSecondaire'
  | 'bordure'
  | 'bordureChamp';

export type Couleurs = Readonly<Record<NomCouleur, string>>;

export const couleursClaires: Couleurs = {
  primaire: '#0369A1',
  surPrimaire: '#FFFFFF',
  secondaire: '#C2410C',
  surSecondaire: '#FFFFFF',
  succes: '#15803D',
  erreur: '#B91C1C',
  alerte: '#B45309',
  surEtat: '#FFFFFF',
  fond: '#F8FAFC',
  surface: '#FFFFFF',
  surfaceAlt: '#EEF2F7',
  texte: '#0F172A',
  texteSecondaire: '#475569',
  bordure: '#E2E8F0',
  bordureChamp: '#64748B',
};

export const couleursSombres: Couleurs = {
  primaire: '#38BDF8',
  surPrimaire: '#082F49',
  secondaire: '#FB923C',
  surSecondaire: '#0B1220',
  succes: '#4ADE80',
  erreur: '#F87171',
  alerte: '#FBBF24',
  surEtat: '#0B1220',
  fond: '#0B1220',
  surface: '#152033',
  surfaceAlt: '#1E2A40',
  texte: '#E2E8F0',
  texteSecondaire: '#94A3B8',
  bordure: '#243049',
  bordureChamp: '#7C8BA1',
};

/** Espacements en points. */
export const espacements = { xs: 4, s: 8, m: 12, l: 16, xl: 24, xxl: 32 } as const;

/** Rayons en points : champs et puces, boutons et cartes, feuilles du bas, avatars et pastilles. */
export const rayons = { petit: 8, moyen: 12, grand: 20, rond: 999 } as const;

/** Tailles fixes en points. */
export const tailles = {
  margeEcran: 16,
  zoneTactile: 44,
  hauteurCommande: 48,
  // shortcut: identite.md ne fixe pas la taille des avatars ; on reprend la zone tactile minimale.
  avatar: 44,
  traitFin: 1,
  traitEpais: 2,
  // shortcut: identite.md ne fixe pas la taille d'une photo de la messagerie (T03.5) ; carré de
  // 200 pt, qui tient dans une bulle de 80 % sur le plus petit écran (320 pt).
  photoMessage: 200,
  // shortcut: identite.md ne fixe pas la carte (T10.1) ; hauteur qui laisse voir le détail du lieu
  // touché sous la carte sur un petit écran, marqueur lisible agrandi au toucher par hitSlop.
  hauteurCarte: 320,
  marqueurCarte: 28,
} as const;

/** Opacités des états d'une commande (appuyée, désactivée). */
export const opacites = { appui: 0.8, desactive: 0.5 } as const;

/** Le texte suit la taille de police du téléphone, jusqu'à 1,5 fois. */
export const echelleTexteMax = 1.5;

/** Familles chargées par usePolices (une famille par graisse, fiable sur Android). */
export const familles = {
  nunito700: 'Nunito_700Bold',
  nunito800: 'Nunito_800ExtraBold',
  dmSans400: 'DMSans_400Regular',
  dmSans500: 'DMSans_500Medium',
  roboto500: 'Roboto_500Medium',
} as const;

export interface StyleTexte {
  fontFamily: string;
  fontSize: number;
  lineHeight: number;
  fontVariant?: 'tabular-nums'[];
}

export type VarianteTexte =
  | 'titreEcran'
  | 'titreSection'
  | 'titreCarte'
  | 'corps'
  | 'corpsFort'
  | 'montant'
  | 'legende'
  | 'bouton';

export const typographie: Readonly<Record<VarianteTexte, StyleTexte>> = {
  titreEcran: { fontFamily: familles.nunito800, fontSize: 28, lineHeight: 34 },
  titreSection: { fontFamily: familles.nunito700, fontSize: 22, lineHeight: 28 },
  titreCarte: { fontFamily: familles.nunito700, fontSize: 18, lineHeight: 24 },
  corps: { fontFamily: familles.dmSans400, fontSize: 16, lineHeight: 24 },
  corpsFort: { fontFamily: familles.dmSans500, fontSize: 16, lineHeight: 24 },
  montant: {
    fontFamily: familles.dmSans500,
    fontSize: 16,
    lineHeight: 24,
    fontVariant: ['tabular-nums'],
  },
  legende: { fontFamily: familles.dmSans400, fontSize: 13, lineHeight: 18 },
  bouton: { fontFamily: familles.dmSans500, fontSize: 16, lineHeight: 20 },
};

/**
 * Bouton « Continuer avec Google » : valeurs imposées par la charte de Google (Sign in with
 * Google, branding guidelines), pas par identite.md. Voir docs/design/identite.md. Hauteur : celle
 * du bouton d'Apple (48 pt, au-dessus des 40 dp standard de Google, permis par sa charte).
 */
export const marqueGoogle = {
  clair: { fond: '#FFFFFF', bordure: '#747775', texte: '#1F1F1F' },
  sombre: { fond: '#131314', bordure: '#8E918F', texte: '#E3E3E3' },
  logo: { bleu: '#4285F4', vert: '#34A853', jaune: '#FBBC05', rouge: '#EA4335' },
  texte: { fontFamily: familles.roboto500, fontSize: 14, lineHeight: 20 },
  tailleLogo: 20,
  margeLogo: 12,
  ecartLogo: 10,
} as const;
