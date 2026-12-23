import { type Groupe, nomPays } from '@allonzy/shared';

import { theme } from '../theme';

/** « Lisbonne, Portugal », ou le pays seul quand le groupe n'a pas de ville. */
export function destination(groupe: Pick<Groupe, 'paysCode' | 'ville'>): string {
  const pays = nomPays(groupe.paysCode);
  return groupe.ville ? `${groupe.ville}, ${pays}` : pays;
}

/** Texte comparable dans une recherche : sans accents ni majuscules. */
export function sansAccents(texte: string): string {
  return texte.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
}

/** Groupes dont le nom, la destination ou l'année contiennent chaque mot cherché. */
export function chercherGroupes(groupes: readonly Groupe[], recherche: string): Groupe[] {
  const mots = sansAccents(recherche).split(/\s+/).filter(Boolean);
  return groupes.filter((groupe) => {
    const annees = `${groupe.dateDebut.slice(0, 4)} ${groupe.dateFin.slice(0, 4)}`;
    const texte = sansAccents(`${groupe.nom} ${destination(groupe)} ${annees}`);
    return mots.every((mot) => texte.includes(mot));
  });
}

/** Lettres qui tiennent sur une ligne du tampon ; au-delà, un code de trois lettres. */
const TAMPON_MAX = 6;
const ARTICLE = /^(?:l[ae]s?\s+|l['’])/i;

/** Tampon d'un voyage : « LISBOA » ou « LIS » (nom long), puis « 04 · 27 ». */
export function lignesTampon(
  groupe: Pick<Groupe, 'paysCode' | 'ville' | 'dateDebut'>,
): [string, string] {
  // Sans l'article : « Les Arcs » donne « ARCS ».
  const lieu = Array.from((groupe.ville ?? nomPays(groupe.paysCode)).replace(ARTICLE, ''));
  const nom = lieu.length <= TAMPON_MAX ? lieu : lieu.slice(0, 3);
  const [annee = '', mois = ''] = groupe.dateDebut.split('-');
  return [nom.join('').toLocaleUpperCase('fr-FR'), `${mois} · ${annee.slice(2)}`];
}

/** Mot manuscrit d'un groupe qui n'en a pas choisi, selon le moment du voyage. */
export function motParDefaut(
  { dateDebut, dateFin }: Pick<Groupe, 'dateDebut' | 'dateFin'>,
  aujourdhui: string,
): string {
  if (aujourdhui < dateDebut) return 'trop hâte !!';
  return aujourdhui <= dateFin ? 'on y est !!' : 'c’était bien !';
}

/** Largeur des capitales de League Gothic, en proportion de la taille (les autres : 0,37). */
const LARGEURS: Record<string, number> = {
  ' ': 0.16,
  '-': 0.22,
  "'": 0.16,
  '’': 0.16,
  I: 0.19,
  J: 0.22,
  L: 0.3,
  M: 0.49,
  W: 0.52,
};
const LARGEUR_COURANTE = 0.37;
/** Largeur moyenne d'une lettre manuscrite (Caveat), en proportion de la taille. */
const LARGEUR_MANUSCRIT = 0.35;

function largeurTitre(texte: string, taille: number): number {
  return Array.from(texte.toLocaleUpperCase('fr-FR')).reduce(
    (somme, lettre) => somme + (LARGEURS[lettre] ?? LARGEUR_COURANTE) * taille,
    0,
  );
}

/**
 * Le mot manuscrit tient-il à droite de la première ligne du titre, comme sur la maquette ?
 * Sinon il passe dessous, pour ne jamais recouvrir le nom du groupe. Largeurs estimées : le web et
 * Android ne donnent pas celle d'une ligne avant l'affichage.
 */
export function motACote(nom: string, mot: string, largeur: number): boolean {
  const { titreAccueil, motAccueil } = theme.typographie;
  const taille = titreAccueil.fontSize;
  const [premier = '', ...suite] = nom.split(' ');
  let ligne = premier;
  for (const morceau of suite) {
    if (largeurTitre(`${ligne} ${morceau}`, taille) > largeur) break;
    ligne = `${ligne} ${morceau}`;
  }
  const manuscrit = Array.from(mot).length * LARGEUR_MANUSCRIT * motAccueil.fontSize;
  return largeurTitre(ligne, taille) + manuscrit + theme.espacements.e8 <= largeur;
}
