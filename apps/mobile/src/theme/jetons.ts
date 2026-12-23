/**
 * Jetons du thème, repris tels quels de docs/design/identite.md (maquette Claude Design).
 * Seul endroit de l'application où une couleur ou une taille est écrite en chiffres.
 */
import type { TextStyle } from 'react-native';

/** Une seule palette : l'application reste claire, quel que soit le réglage du téléphone. */
export const couleurs = {
  fond: '#F6F3EC',
  blanc: '#FFFFFF',
  encre: '#141414',
  texteSecondaire: '#5E5A52',
  texteAttenue: '#3D3A34',
  /** Texte secondaire posé sur une carte de couleur. */
  texteSurCouleur: '#2B2B2B',
  corail: '#FF6B4A',
  jaune: '#FFD84D',
  lilas: '#C9BBFF',
  menthe: '#A6E3C0',
  rose: '#F9A8D4',
  bleu: '#1D4ED8',
  sable: '#EDE6D6',
  pierre: '#E9E4D8',
  trait: '#E4DFD3',
  traitSable: '#DDD6C6',
  erreur: '#B91C1C',
  succes: '#166534',
  ciel: '#BFE0F5',
  peche: '#FFC9A8',
  route: '#8A8578',
  voile: 'rgba(20,20,20,0.55)',
  adhesifJaune: 'rgba(255,216,77,0.9)',
  adhesifLilas: 'rgba(201,187,255,0.9)',
  adhesifMenthe: 'rgba(166,227,192,0.9)',
  transparent: 'transparent',
} as const;

export type NomCouleur = keyof typeof couleurs;
export type Couleurs = typeof couleurs;

/** Couleurs des avatars, dans l'ordre d'arrivée des membres ; « Toi » est toujours à l'encre. */
export const couleursMembres = ['jaune', 'lilas', 'menthe', 'rose'] as const;
export type CouleurMembre = (typeof couleursMembres)[number];

/** Espacements en points, nommés par leur valeur : la maquette en emploie toute l'échelle. */
export const espacements = {
  e2: 2,
  e3: 3,
  e4: 4,
  e6: 6,
  e8: 8,
  e10: 10,
  e12: 12,
  e14: 14,
  e16: 16,
  e20: 20,
  e24: 24,
  e28: 28,
} as const;

export const rayons = {
  /** Coin « parlant » d'une bulle, barre de sondage. */
  coin: 4,
  segment: 12,
  /** Boutons, champs et vignettes de la galerie. */
  bouton: 14,
  bulle: 16,
  tuile: 18,
  liste: 20,
  onglet: 22,
  carte: 24,
  feuille: 28,
  affiche: 32,
  rond: 999,
} as const;

/** Tailles fixes en points. */
export const tailles = {
  margeEcran: 20,
  /** Haut du contenu sur l'écran de la maquette, encoche comprise. */
  hautEcran: 56,
  zoneTactile: 44,
  boutonMoyen: 48,
  boutonGrand: 52,
  segment: 40,
  traitFin: 1,
  contour: 1.5,
  traitEpais: 2,
  traitSelection: 3,
  avatarMini: 30,
  avatar: 32,
  avatarLigne: 36,
  avatarProfil: 84,
  tampon: 58,
  tamponGrand: 60,
  puce: 32,
  puceRole: 26,
  pastille: 24,
  icone: 20,
  iconeMoyenne: 18,
  iconePetite: 14,
  lienDiscret: 32,
  ligneTotal: 52,
  ligneDepense: 58,
  ligneActivite: 60,
  ligneProfil: 46,
  ligneMembre: 44,
  ligneParticipant: 47,
  ligneCarte: 43,
  ligneTrajet: 41,
  tuileMenu: 54,
  heureActivite: 56,
  caseACocher: 22,
  interrupteurLargeur: 48,
  interrupteurHauteur: 28,
  interrupteurBouton: 22,
  polaroid: 60,
  dessinLargeur: 52,
  dessinHauteur: 44,
  polaroidGrand: 96,
  dessinGrandLargeur: 84,
  dessinGrandHauteur: 72,
  adhesifLargeur: 40,
  adhesifHauteur: 16,
  adhesifHaut: -8,
  adhesifGauche: 28,
  affiche: 280,
  affichePied: 18,
  avatarMoi: 44,
  payeur: 62,
  tuileLargeur: 150,
  bulle: 270,
  sondage: 290,
  barreSondage: 8,
  polaroidMessage: 172,
  photoMessage: 160,
  photoMessageHauteur: 84,
  margeBulle: 9,
  vignette: 110,
  hauteurCarte: 330,
  remonteeFiche: -36,
  marqueur: 28,
  marqueurChoisi: 36,
  numeroEtape: 26,
  /** Message le plus haut que la zone de saisie atteint avant de défiler (environ 5 lignes). */
  saisieMax: 120,
  /** En dessous, le texte indicatif de la messagerie est raccourci. */
  ecranEtroit: 360,
  chevauchement: -8,
  motHaut: 40,
} as const;

/** Rotations de la maquette : tampons, polaroïds et mots manuscrits. */
export const rotations = {
  tampon: '12deg',
  mot: '-6deg',
  affiche: '-4deg',
  photoMessage: '-2deg',
  maPhoto: '2deg',
  termine: '5deg',
  polaroids: ['-6deg', '4deg', '-3deg'],
  adhesifs: ['-4deg', '5deg', '-6deg'],
  /** Décalage vertical des trois polaroïds de l'écran de bienvenue. */
  decalages: [0, -14, 10],
} as const;

export const ombres = {
  polaroid: '0 1px 4px rgba(20,20,20,0.18)',
  polaroidGrand: '0 2px 6px rgba(20,20,20,0.2)',
  fiche: '0 2px 8px rgba(20,20,20,0.12)',
} as const;

/** Opacités des états d'une commande (appuyée, désactivée). */
export const opacites = { appui: 0.8, desactive: 0.5 } as const;

/** Le texte suit la taille de police du téléphone, jusqu'à 1,5 fois. */
export const echelleTexteMax = 1.5;
/** Titres en League Gothic, déjà très grands : agrandis au plus 1,15 fois. */
export const echelleTitreMax = 1.15;

/** Familles chargées par usePolices (une famille par graisse, fiable sur Android). */
export const familles = {
  titre: 'LeagueGothic_400Regular',
  texte400: 'DMSans_400Regular',
  texte500: 'DMSans_500Medium',
  texte700: 'DMSans_700Bold',
  manuscrit: 'Caveat_400Regular',
  roboto500: 'Roboto_500Medium',
} as const;

/** Style dont la taille et l'interligne sont toujours donnés. */
type StyleTexte = TextStyle & { fontSize: number; lineHeight: number };

/** Hauteur naturelle d'une ligne de League Gothic et de DM Sans, en proportion de la taille. */
const LIGNE_TITRE = 1.2;
const LIGNE_TEXTE = 1.302;

/**
 * Titre en capitales. L'interligne serré de la maquette couperait les accents (É, À) sur le
 * téléphone : la marge intérieure leur rend la place, la marge négative l'annule dans la page.
 */
function titre(taille: number, ligne = 1): StyleTexte {
  const accent = Math.ceil(((LIGNE_TITRE - ligne) / 2) * taille);
  return {
    fontFamily: familles.titre,
    fontSize: taille,
    lineHeight: taille * ligne,
    textTransform: 'uppercase',
    paddingTop: accent,
    marginTop: -accent,
  };
}

const GRAISSES = { 400: familles.texte400, 500: familles.texte500, 700: familles.texte700 };

function texte(taille: number, graisse: 400 | 500 | 700, ligne = LIGNE_TEXTE): StyleTexte {
  return {
    fontFamily: GRAISSES[graisse],
    fontSize: taille,
    lineHeight: taille * ligne,
  };
}

function manuscrit(taille: number, ligne = 1): StyleTexte {
  return { fontFamily: familles.manuscrit, fontSize: taille, lineHeight: taille * ligne };
}

/** Styles de texte de la maquette, du plus grand au plus petit dans chaque police. */
export const typographie = {
  affiche: titre(120, 0.85),
  montantGeant: titre(88, 0.95),
  titreAccueil: titre(84, 0.9),
  titreProfil: titre(72, 0.9),
  titrePage: titre(64, 0.95),
  chiffre: titre(60, 0.95),
  montantSolde: titre(52, 0.9),
  titreMessages: titre(48, 0.95),
  titreGrandeCarte: titre(40),
  titreFormulaire: titre(38),
  titreCarte: titre(34),
  titreTuile: titre(32, 0.95),
  enseigne: titre(30),
  titreActivite: titre(28),
  titreSection: titre(24),
  titreSousSection: titre(22),

  accroche: texte(20, 500, 1.3),
  boutonGrand: texte(16, 700),
  saisie: texte(16, 400),
  corps: texte(15, 400, 1.3),
  corpsMoyen: texte(15, 500),
  corpsFort: texte(15, 700),
  courant: texte(14, 400),
  resume: texte(14, 400, 1.35),
  description: texte(14, 400, 1.4),
  texteMoyen: texte(14, 500),
  bouton: texte(14, 700),
  detail: texte(13, 400),
  phrase: texte(13, 400, 1.4),
  detailFort: texte(13, 700),
  mention: texte(12, 400),
  mentionMoyenne: texte(12, 500),
  mentionForte: texte(12, 700),
  tampon: texte(12, 700, 1.15),
  surtitreCarte: { ...texte(12, 700), letterSpacing: 0.24, textTransform: 'uppercase' },
  etiquette: { ...texte(12, 700), letterSpacing: 0.96, textTransform: 'uppercase' },

  motAffiche: manuscrit(30),
  motAccueil: manuscrit(24),
  motProfil: manuscrit(22),
  legendeMessage: manuscrit(18, 1.3),
  legendePolaroid: manuscrit(17, 1.3),
} as const satisfies Record<string, TextStyle>;

export type VarianteTexte = keyof typeof typographie;

/**
 * Bouton officiel « Continuer avec Google » : valeurs imposées par la charte de Google (Sign in
 * with Google, branding guidelines). Gardé pour le ticket #205, absent de l'écran d'ici là.
 */
export const marqueGoogle = {
  fond: '#FFFFFF',
  bordure: '#747775',
  libelle: '#1F1F1F',
  logo: { bleu: '#4285F4', vert: '#34A853', jaune: '#FBBC05', rouge: '#EA4335' },
  texte: { fontFamily: familles.roboto500, fontSize: 14, lineHeight: 20 },
  tailleLogo: 20,
  margeLogo: 12,
  ecartLogo: 10,
} as const;
